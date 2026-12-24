import { useState } from 'react';
import { apiAssetUrl } from '../lib/api-config';
import './UserAvatar.css';

type UserAvatarProps = {
  name: string;
  image: string | null;
  /** Sizing and border styles owned by the surface that renders the avatar. */
  className?: string;
};

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase() || '?';
}

/**
 * A person's square avatar: their uploaded image when it loads, otherwise
 * their initials. It is decorative because the person's name is always
 * rendered next to it.
 */
export function UserAvatar({ name, image, className }: UserAvatarProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const showImage = image !== null && image !== failedImage;

  return (
    <span
      className={
        className === undefined ? 'user-avatar' : `user-avatar ${className}`
      }
      aria-hidden="true"
    >
      {showImage ? (
        <img
          className="user-avatar__img"
          src={apiAssetUrl(image)}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedImage(image)}
        />
      ) : (
        initialsFor(name)
      )}
    </span>
  );
}
