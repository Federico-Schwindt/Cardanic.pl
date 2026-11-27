import { iconSvg, type IconName } from '../../lib/icons.ts';

export function Icon({ name, size = 20, class: cls = '' }: { name: IconName; size?: number; class?: string }) {
  return <span class="inline-flex shrink-0" dangerouslySetInnerHTML={{ __html: iconSvg(name, size, cls) }} />;
}
