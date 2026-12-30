import { avatarUrl, findAvatar } from '../lib/avatars';
import Icon from './Icon';

interface AvatarProps {
  avatarId: string | null | undefined;
  size?: number;
  className?: string;
}

export default function Avatar({ avatarId, size = 40, className = '' }: AvatarProps) {
  const avatar = findAvatar(avatarId);
  if (!avatar) {
    return (
      <span className={`avatar-fallback ${className}`} style={{ width: size, height: size }} aria-hidden="true">
        <Icon name="user" size={Math.round(size * 0.52)} />
      </span>
    );
  }
  return (
    <img
      className={`avatar-img ${className}`}
      src={avatarUrl(avatar)}
      alt={avatar.name}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      loading="lazy"
    />
  );
}
