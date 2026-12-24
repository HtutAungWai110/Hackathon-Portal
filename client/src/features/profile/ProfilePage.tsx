import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { PencilIcon } from 'lucide-react';
import { AppNav } from '../../components/AppNav';
import { StatusScreen } from '../../components/StatusScreen';
import { TextField } from '../../components/TextField';
import { authErrorMessage } from '../../lib/auth-error';
import { formatMoment } from '../../lib/event-display';
import { nameRules } from '../../lib/validation';
import { useSession, useUpdateProfile, useUploadAvatar } from '../auth/session';
import { AvatarUpload } from './AvatarUpload';
import './profile.css';

type ProfileValues = {
  name: string;
};

export function ProfilePage() {
  const session = useSession();
  const user = session.data?.user;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    defaultValues: { name: user?.name ?? '' },
  });

  const updateProfile = useUpdateProfile();
  const uploadAvatar = useUploadAvatar();
  const [isEditing, setIsEditing] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const { ref: registerNameRef, ...nameField } = register(
    'name',
    nameRules,
  );

  // Moving into edit mode focuses the field so a keyboard user can type
  // straight away; leaving it does nothing.
  useEffect(() => {
    if (isEditing) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditing]);

  if (user === undefined) {
    return <StatusScreen busy title="Loading your profile" />;
  }

  const startEditing = () => {
    updateProfile.reset();
    setIsEditing(true);
  };

  const cancelEditing = () => {
    updateProfile.reset();
    reset({ name: user.name });
    setIsEditing(false);
  };

  const submit = handleSubmit(async (values) => {
    try {
      const saved = await updateProfile.mutateAsync({
        name: values.name.trim(),
      });
      reset({ name: saved.user.name });
      setIsEditing(false);
    } catch {
      // Rendered from `updateProfile.error` above the form.
    }
  });

  const handleAvatarUpload = (file: File) => {
    uploadAvatar.reset();
    uploadAvatar.mutate(file);
  };

  const roleLabel = user.role === 'admin' ? 'Organiser' : 'Participant';

  return (
    <div className="profile">
      <section className="profile-stage">
        <AppNav />
        <div className="profile-stage__inner">
          <p className="profile-eyebrow">Account</p>
          <h1 className="profile-title">Your profile.</h1>
          <p className="profile-lede">
            The name on your account is what organisers and participants see
            across the portal.
          </p>
        </div>
      </section>

      <main className="profile-main">
        <div className="profile-layout">
          <section
            className="profile-card profile-identity"
            aria-labelledby="profile-identity-title"
          >
            <div className="profile-identity__head">
              <AvatarUpload
                name={user.name}
                image={user.image}
                uploading={uploadAvatar.isPending}
                uploadError={
                  uploadAvatar.error !== null
                    ? authErrorMessage(uploadAvatar.error)
                    : null
                }
                onUpload={handleAvatarUpload}
              />
              <div className="profile-identity__copy">
                <p className="profile-eyebrow">Signed in as</p>
                <h2
                  className="profile-card__name"
                  id="profile-identity-title"
                >
                  {user.name}
                </h2>
                <p className="profile-identity__email">{user.email}</p>
              </div>
            </div>

            <dl className="profile-facts">
              <div className="profile-fact">
                <dt>Role</dt>
                <dd>{roleLabel}</dd>
              </div>
              <div className="profile-fact">
                <dt>Member since</dt>
                <dd>{formatMoment(user.createdAt) ?? 'Unknown'}</dd>
              </div>
            </dl>
          </section>

          <section
            className="profile-card profile-edit"
            aria-labelledby="profile-edit-title"
          >
            <p className="profile-eyebrow">Edit</p>
            <h2 className="profile-card__title" id="profile-edit-title">
              Display name
            </h2>
            <p className="profile-card__lede">
              This name appears in the navigation bar, on your applications,
              and in participant lists.
            </p>

            {updateProfile.error !== null ? (
              <p className="alert profile-banner" role="alert">
                {authErrorMessage(updateProfile.error)}
              </p>
            ) : null}

            {updateProfile.isSuccess && !isEditing ? (
              <p
                className="alert alert--success profile-banner"
                role="status"
              >
                Your name has been updated.
              </p>
            ) : null}

            <form className="profile-form" onSubmit={submit} noValidate>
              <TextField
                label="Display name"
                autoComplete="name"
                required
                maxLength={100}
                readOnly={!isEditing}
                hint={isEditing ? '2 to 100 characters.' : undefined}
                error={isEditing ? errors.name?.message : undefined}
                ref={(node) => {
                  registerNameRef(node);
                  nameInputRef.current = node;
                }}
                action={
                  isEditing ? undefined : (
                    <button
                      className="field__action"
                      type="button"
                      title="Edit display name"
                      aria-label="Edit display name"
                      onClick={startEditing}
                    >
                      <PencilIcon aria-hidden="true" />
                    </button>
                  )
                }
                {...nameField}
              />

              {isEditing ? (
                <div className="profile-form__actions">
                  <button
                    className="button button--primary"
                    type="submit"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? 'Saving' : 'Save name'}
                  </button>
                  <button
                    className="button button--quiet"
                    type="button"
                    disabled={isSubmitting}
                    onClick={cancelEditing}
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
