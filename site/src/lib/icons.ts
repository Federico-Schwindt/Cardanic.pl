/** Phosphor icons: official SVG assets from @phosphor-icons/core, explicitly imported (only these get bundled). */
import arrowRight from '@phosphor-icons/core/assets/regular/arrow-right.svg?raw';
import bag from '@phosphor-icons/core/assets/regular/bag.svg?raw';
import carProfile from '@phosphor-icons/core/assets/regular/car-profile.svg?raw';
import check from '@phosphor-icons/core/assets/regular/check.svg?raw';
import envelope from '@phosphor-icons/core/assets/regular/envelope-simple.svg?raw';
import gauge from '@phosphor-icons/core/assets/regular/gauge.svg?raw';
import instagram from '@phosphor-icons/core/assets/regular/instagram-logo.svg?raw';
import list from '@phosphor-icons/core/assets/regular/list.svg?raw';
import lock from '@phosphor-icons/core/assets/regular/lock-simple.svg?raw';
import search from '@phosphor-icons/core/assets/bold/magnifying-glass-bold.svg?raw';
import minus from '@phosphor-icons/core/assets/regular/minus.svg?raw';
import pkg from '@phosphor-icons/core/assets/regular/package.svg?raw';
import plus from '@phosphor-icons/core/assets/regular/plus.svg?raw';
import signOut from '@phosphor-icons/core/assets/regular/sign-out.svg?raw';
import trash from '@phosphor-icons/core/assets/regular/trash.svg?raw';
import truck from '@phosphor-icons/core/assets/regular/truck.svg?raw';
import user from '@phosphor-icons/core/assets/regular/user-circle.svg?raw';
import warning from '@phosphor-icons/core/assets/regular/warning.svg?raw';
import whatsapp from '@phosphor-icons/core/assets/fill/whatsapp-logo-fill.svg?raw';
import wrench from '@phosphor-icons/core/assets/regular/wrench.svg?raw';
import x from '@phosphor-icons/core/assets/regular/x.svg?raw';

const ICONS = {
  'arrow-right': arrowRight, bag, 'car-profile': carProfile, check, envelope, gauge, instagram, list, lock, search, minus,
  package: pkg, plus, 'sign-out': signOut, trash, truck, user, warning, whatsapp, wrench, x,
} as const;

export type IconName = keyof typeof ICONS;

export function iconSvg(name: IconName, size = 20, cls = ''): string {
  return ICONS[name].replace('<svg ', `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false" class="${cls}" `);
}
