import { useEffect, useId, useRef, useState } from 'react';
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  SyntheticEvent,
} from 'react';
import { ZoomInIcon, ZoomOutIcon } from 'lucide-react';
import './AvatarCropDialog.css';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;
const MIN_CROP_SIZE = 56;
const OUTPUT_SIZE = 512;

type AvatarCropDialogProps = {
  open: boolean;
  /** Object URL for the picked file, or null when the dialog is closed. */
  imageUrl: string | null;
  onCancel: () => void;
  /** Receives the square PNG rendered from the chosen crop. */
  onUpload: (file: File) => void;
};

type CropEditorProps = {
  imageUrl: string;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onCancel: () => void;
  onUpload: (file: File) => void;
};

type NaturalSize = { width: number; height: number };
type Point = { x: number; y: number };
type CropBox = Point & { size: number };
type Bounds = { left: number; top: number; right: number; bottom: number };
type Handle = 'nw' | 'ne' | 'sw' | 'se';

type Geometry = {
  scale: number;
  drawWidth: number;
  drawHeight: number;
  imageLeft: number;
  imageTop: number;
  bounds: Bounds;
};

type DragState =
  | {
      type: 'move';
      pointerId: number;
      startX: number;
      startY: number;
      origin: CropBox;
    }
  | {
      type: 'pan';
      pointerId: number;
      startX: number;
      startY: number;
      origin: Point;
    }
  | {
      type: 'resize';
      pointerId: number;
      startX: number;
      startY: number;
      handle: Handle;
      origin: CropBox;
    };

const HANDLES: readonly Handle[] = ['nw', 'ne', 'sw', 'se'];
const HANDLE_LABELS: Record<Handle, string> = {
  nw: 'top left',
  ne: 'top right',
  sw: 'bottom left',
  se: 'bottom right',
};

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function fitScale(natural: NaturalSize, stageSize: number): number {
  return Math.min(stageSize / natural.width, stageSize / natural.height);
}

function imageGeometry(
  natural: NaturalSize,
  stageSize: number,
  zoom: number,
  pan: Point,
): Geometry {
  const scale = fitScale(natural, stageSize) * zoom;
  const drawWidth = natural.width * scale;
  const drawHeight = natural.height * scale;
  const imageLeft = stageSize / 2 + pan.x - drawWidth / 2;
  const imageTop = stageSize / 2 + pan.y - drawHeight / 2;
  const bounds: Bounds = {
    left: Math.max(0, imageLeft),
    top: Math.max(0, imageTop),
    right: Math.min(stageSize, imageLeft + drawWidth),
    bottom: Math.min(stageSize, imageTop + drawHeight),
  };
  return { scale, drawWidth, drawHeight, imageLeft, imageTop, bounds };
}

function clampCrop(crop: CropBox, bounds: Bounds): CropBox {
  const maxSize = Math.max(
    0,
    Math.min(bounds.right - bounds.left, bounds.bottom - bounds.top),
  );
  const minimum = Math.min(MIN_CROP_SIZE, maxSize);
  const size = clamp(crop.size, minimum, maxSize);
  const x = clamp(crop.x, bounds.left, Math.max(bounds.left, bounds.right - size));
  const y = clamp(crop.y, bounds.top, Math.max(bounds.top, bounds.bottom - size));
  return { x, y, size };
}

function clampPanBasic(
  pan: Point,
  natural: NaturalSize,
  stageSize: number,
  zoom: number,
): Point {
  const scale = fitScale(natural, stageSize) * zoom;
  const maxX = Math.max(0, (natural.width * scale - stageSize) / 2);
  const maxY = Math.max(0, (natural.height * scale - stageSize) / 2);
  return { x: clamp(pan.x, -maxX, maxX), y: clamp(pan.y, -maxY, maxY) };
}

/**
 * Pan the image while keeping the crop box fully inside it. Without this the
 * box would have to slide when the image edge is reached, which feels wrong
 * when the user is positioning the photo under a fixed selection.
 */
function clampPanWithCrop(
  pan: Point,
  natural: NaturalSize,
  stageSize: number,
  zoom: number,
  crop: CropBox,
): Point {
  const scale = fitScale(natural, stageSize) * zoom;
  const drawWidth = natural.width * scale;
  const drawHeight = natural.height * scale;
  const stageMaxX = Math.max(0, (drawWidth - stageSize) / 2);
  const stageMaxY = Math.max(0, (drawHeight - stageSize) / 2);

  const cropMinX = crop.x + crop.size - stageSize / 2 - drawWidth / 2;
  const cropMaxX = crop.x - stageSize / 2 + drawWidth / 2;
  const cropMinY = crop.y + crop.size - stageSize / 2 - drawHeight / 2;
  const cropMaxY = crop.y - stageSize / 2 + drawHeight / 2;

  const minX = Math.max(-stageMaxX, cropMinX);
  const maxX = Math.min(stageMaxX, cropMaxX);
  const minY = Math.max(-stageMaxY, cropMinY);
  const maxY = Math.min(stageMaxY, cropMaxY);

  return {
    x: minX <= maxX ? clamp(pan.x, minX, maxX) : clamp(pan.x, -stageMaxX, stageMaxX),
    y: minY <= maxY ? clamp(pan.y, minY, maxY) : clamp(pan.y, -stageMaxY, stageMaxY),
  };
}

function resizeCrop(
  handle: Handle,
  origin: CropBox,
  desiredSize: number,
  bounds: Bounds,
): CropBox {
  const east = handle === 'ne' || handle === 'se';
  const south = handle === 'se' || handle === 'sw';
  const anchorX = east ? origin.x : origin.x + origin.size;
  const anchorY = south ? origin.y : origin.y + origin.size;

  const maxHorizontal = east ? bounds.right - anchorX : anchorX - bounds.left;
  const maxVertical = south ? bounds.bottom - anchorY : anchorY - bounds.top;
  const hardMaximum = Math.max(0, Math.min(maxHorizontal, maxVertical));
  const minimum = Math.min(MIN_CROP_SIZE, hardMaximum);
  const size = clamp(desiredSize, minimum, hardMaximum);
  const x = east ? anchorX : anchorX - size;
  const y = south ? anchorY : anchorY - size;
  return { x, y, size };
}

function CropEditor({
  imageUrl,
  busy,
  onBusyChange,
  onCancel,
  onUpload,
}: CropEditorProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const [stageSize, setStageSize] = useState(340);
  const [natural, setNatural] = useState<NaturalSize | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [crop, setCrop] = useState<CropBox | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) {
      return;
    }
    const measure = () => {
      const width = stage.getBoundingClientRect().width;
      if (width > 0) {
        setStageSize(width);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, []);

  const geometry =
    natural === null
      ? null
      : imageGeometry(natural, stageSize, zoom, pan);
  const renderedCrop =
    geometry === null || crop === null ? null : clampCrop(crop, geometry.bounds);

  function handleImageLoad(event: SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget;
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (width === 0 || height === 0) {
      setLoadError("Couldn't read that image. Try another file.");
      return;
    }

    const rect = stageRef.current?.getBoundingClientRect();
    const size = rect !== undefined && rect.width > 0 ? rect.width : stageSize;
    if (Math.abs(size - stageSize) > 0.5) {
      setStageSize(size);
    }

    const nextNatural = { width, height };
    const initial = imageGeometry(nextNatural, size, MIN_ZOOM, { x: 0, y: 0 });
    const available = Math.min(
      initial.bounds.right - initial.bounds.left,
      initial.bounds.bottom - initial.bounds.top,
    );
    const cropSize = available * 0.74;
    setNatural(nextNatural);
    setLoadError(null);
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setCrop({
      x: (initial.bounds.left + initial.bounds.right) / 2 - cropSize / 2,
      y: (initial.bounds.top + initial.bounds.bottom) / 2 - cropSize / 2,
      size: cropSize,
    });
  }

  function changeZoom(next: number) {
    const clampedZoom = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (natural === null) {
      setZoom(clampedZoom);
      return;
    }

    const nextBasicPan = clampPanBasic(pan, natural, stageSize, clampedZoom);
    const nextGeometry = imageGeometry(
      natural,
      stageSize,
      clampedZoom,
      nextBasicPan,
    );
    const nextCrop =
      renderedCrop === null
        ? null
        : clampCrop(renderedCrop, nextGeometry.bounds);
    const nextPan =
      nextCrop === null
        ? nextBasicPan
        : clampPanWithCrop(
            nextBasicPan,
            natural,
            stageSize,
            clampedZoom,
            nextCrop,
          );

    setZoom(clampedZoom);
    setPan(nextPan);
    if (nextCrop !== null) {
      setCrop(nextCrop);
    }
  }

  function startMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (renderedCrop === null || busy) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    stageRef.current?.setPointerCapture(event.pointerId);
    dragRef.current = {
      type: 'move',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: renderedCrop,
    };
  }

  function startResize(
    event: ReactPointerEvent<HTMLButtonElement>,
    handle: Handle,
  ) {
    if (renderedCrop === null || busy) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    stageRef.current?.setPointerCapture(event.pointerId);
    dragRef.current = {
      type: 'resize',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      handle,
      origin: renderedCrop,
    };
  }

  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (
      renderedCrop === null ||
      natural === null ||
      geometry === null ||
      busy
    ) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    event.preventDefault();
    stageRef.current?.setPointerCapture(event.pointerId);
    dragRef.current = {
      type: 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: pan,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (
      drag === null ||
      drag.pointerId !== event.pointerId ||
      natural === null ||
      geometry === null
    ) {
      return;
    }

    const rect = stageRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0) {
      return;
    }
    const ratio = stageSize / rect.width;
    const deltaX = (event.clientX - drag.startX) * ratio;
    const deltaY = (event.clientY - drag.startY) * ratio;

    if (drag.type === 'move') {
      setCrop(
        clampCrop(
          {
            x: drag.origin.x + deltaX,
            y: drag.origin.y + deltaY,
            size: drag.origin.size,
          },
          geometry.bounds,
        ),
      );
      return;
    }

    if (drag.type === 'pan') {
      if (renderedCrop === null) {
        return;
      }
      setPan(
        clampPanWithCrop(
          {
            x: drag.origin.x + deltaX,
            y: drag.origin.y + deltaY,
          },
          natural,
          stageSize,
          zoom,
          renderedCrop,
        ),
      );
      return;
    }

    const east = drag.handle === 'ne' || drag.handle === 'se';
    const south = drag.handle === 'se' || drag.handle === 'sw';
    const growth =
      ((east ? 1 : -1) * deltaX + (south ? 1 : -1) * deltaY) / 2;
    setCrop(
      resizeCrop(
        drag.handle,
        drag.origin,
        drag.origin.size + growth,
        geometry.bounds,
      ),
    );
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
  }

  function moveCropWithKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (
      renderedCrop === null ||
      geometry === null ||
      busy ||
      event.target !== event.currentTarget
    ) {
      return;
    }
    const step = event.shiftKey ? 16 : 4;
    let deltaX = 0;
    let deltaY = 0;
    if (event.key === 'ArrowLeft') {
      deltaX = -step;
    } else if (event.key === 'ArrowRight') {
      deltaX = step;
    } else if (event.key === 'ArrowUp') {
      deltaY = -step;
    } else if (event.key === 'ArrowDown') {
      deltaY = step;
    } else {
      return;
    }
    event.preventDefault();
    setCrop(
      clampCrop(
        {
          x: renderedCrop.x + deltaX,
          y: renderedCrop.y + deltaY,
          size: renderedCrop.size,
        },
        geometry.bounds,
      ),
    );
  }

  function resizeCropWithKeys(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    handle: Handle,
  ) {
    if (renderedCrop === null || geometry === null || busy) {
      return;
    }
    const step = event.shiftKey ? 16 : 6;
    let delta: number;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      delta = step;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      delta = -step;
    } else {
      return;
    }
    event.preventDefault();
    setCrop(
      resizeCrop(
        handle,
        renderedCrop,
        renderedCrop.size + delta,
        geometry.bounds,
      ),
    );
  }

  async function createCroppedFile(): Promise<File | null> {
    const image = imgRef.current;
    if (
      image === null ||
      natural === null ||
      geometry === null ||
      renderedCrop === null
    ) {
      return null;
    }

    const sourceSize = renderedCrop.size / geometry.scale;
    const rawX = (renderedCrop.x - geometry.imageLeft) / geometry.scale;
    const rawY = (renderedCrop.y - geometry.imageTop) / geometry.scale;
    const sourceX = clamp(rawX, 0, Math.max(0, natural.width - sourceSize));
    const sourceY = clamp(rawY, 0, Math.max(0, natural.height - sourceSize));

    const output = document.createElement('canvas');
    output.width = OUTPUT_SIZE;
    output.height = OUTPUT_SIZE;
    const context = output.getContext('2d');
    if (context === null) {
      return null;
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceSize,
      sourceSize,
      0,
      0,
      OUTPUT_SIZE,
      OUTPUT_SIZE,
    );

    const blob = await new Promise<Blob | null>((resolve) => {
      output.toBlob(resolve, 'image/png');
    });
    if (blob === null) {
      return null;
    }
    return new File([blob], 'avatar.png', { type: 'image/png' });
  }

  async function confirmCrop() {
    if (renderedCrop === null || busy) {
      return;
    }
    onBusyChange(true);
    try {
      const file = await createCroppedFile();
      if (file === null) {
        setLoadError("Couldn't crop that image. Try another file.");
        return;
      }
      onUpload(file);
    } finally {
      onBusyChange(false);
    }
  }

  const ready = natural !== null && renderedCrop !== null && loadError === null;
  const imageStyle =
    geometry === null
      ? { opacity: 0 }
      : {
          left: `${geometry.imageLeft}px`,
          top: `${geometry.imageTop}px`,
          width: `${geometry.drawWidth}px`,
          height: `${geometry.drawHeight}px`,
        };

  return (
    <>
      <div
        ref={stageRef}
        className="avatar-crop__stage"
        onPointerDown={startPan}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <img
          ref={imgRef}
          className="avatar-crop__image"
          src={imageUrl}
          alt=""
          draggable={false}
          style={imageStyle}
          onLoad={handleImageLoad}
          onError={() => {
            setLoadError("Couldn't read that image. Try another file.");
          }}
        />

        {renderedCrop !== null ? (
          <div
            className="avatar-crop__box"
            style={{
              left: `${renderedCrop.x}px`,
              top: `${renderedCrop.y}px`,
              width: `${renderedCrop.size}px`,
              height: `${renderedCrop.size}px`,
            }}
            role="group"
            tabIndex={0}
            aria-label="Square 1:1 crop area. Drag to move, or use the arrow keys."
            onPointerDown={startMove}
            onKeyDown={moveCropWithKeys}
          >
            <span
              className="avatar-crop__grid-line avatar-crop__grid-line--v1"
              aria-hidden="true"
            />
            <span
              className="avatar-crop__grid-line avatar-crop__grid-line--v2"
              aria-hidden="true"
            />
            <span
              className="avatar-crop__grid-line avatar-crop__grid-line--h1"
              aria-hidden="true"
            />
            <span
              className="avatar-crop__grid-line avatar-crop__grid-line--h2"
              aria-hidden="true"
            />

            {HANDLES.map((handle) => (
              <button
                key={handle}
                className={`avatar-crop__handle avatar-crop__handle--${handle}`}
                type="button"
                aria-label={`Resize crop area from the ${HANDLE_LABELS[handle]} corner. Arrow keys adjust size.`}
                onPointerDown={(event) => startResize(event, handle)}
                onKeyDown={(event) => resizeCropWithKeys(event, handle)}
              />
            ))}
          </div>
        ) : null}

        {natural === null && loadError === null ? (
          <p className="avatar-crop__status" role="status">
            Loading photo…
          </p>
        ) : null}
      </div>

      <div className="avatar-crop__zoom">
        <button
          className="avatar-crop__zoom-button"
          type="button"
          aria-label="Zoom out"
          disabled={!ready || busy || zoom <= MIN_ZOOM}
          onClick={() => changeZoom(zoom - ZOOM_STEP)}
        >
          <ZoomOutIcon aria-hidden="true" />
        </button>
        <input
          className="avatar-crop__range"
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          disabled={!ready || busy}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            changeZoom(Number(event.target.value));
          }}
        />
        <button
          className="avatar-crop__zoom-button"
          type="button"
          aria-label="Zoom in"
          disabled={!ready || busy || zoom >= MAX_ZOOM}
          onClick={() => changeZoom(zoom + ZOOM_STEP)}
        >
          <ZoomInIcon aria-hidden="true" />
        </button>
      </div>

      <p className="avatar-crop__hint">
        Drag the 1:1 grid to move the crop, drag a corner to resize it, and drag
        the photo or zoom to position the image underneath.
      </p>

      {loadError !== null ? (
        <p className="avatar-crop__error" role="alert">
          {loadError}
        </p>
      ) : null}

      <div className="avatar-crop__actions">
        <button
          className="button button--ghost"
          type="button"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          className="button button--primary"
          type="button"
          disabled={!ready || busy}
          onClick={() => {
            void confirmCrop();
          }}
        >
          {busy ? 'Preparing…' : 'Upload avatar'}
        </button>
      </div>
    </>
  );
}

/**
 * Shows the picked file in a native modal crop dialog. Nothing is uploaded
 * until the user confirms: the square crop is rendered to a PNG file and only
 * that file reaches the API. Native `showModal` gives focus trapping, Escape
 * to cancel, and focus restoration to the button that opened the picker.
 */
export function AvatarCropDialog({
  open,
  imageUrl,
  onCancel,
  onUpload,
}: AvatarCropDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      className="avatar-crop-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="avatar-crop-dialog__panel">
        <p className="avatar-crop-dialog__eyebrow">Avatar</p>
        <h2 className="avatar-crop-dialog__title" id={titleId}>
          Crop your photo
        </h2>

        {open && imageUrl !== null ? (
          <CropEditor
            key={imageUrl}
            imageUrl={imageUrl}
            busy={busy}
            onBusyChange={setBusy}
            onCancel={onCancel}
            onUpload={onUpload}
          />
        ) : null}
      </div>
    </dialog>
  );
}
