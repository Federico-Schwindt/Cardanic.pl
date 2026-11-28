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
import arrowsClockwise from '@phosphor-icons/core/assets/regular/arrows-clockwise.svg?raw';
import shareNetwork from '@phosphor-icons/core/assets/regular/share-network.svg?raw';
import play from '@phosphor-icons/core/assets/regular/play.svg?raw';
import pause from '@phosphor-icons/core/assets/regular/pause.svg?raw';
import tag from '@phosphor-icons/core/assets/regular/tag.svg?raw';
import arrowLeft from '@phosphor-icons/core/assets/regular/arrow-left.svg?raw';
import info from '@phosphor-icons/core/assets/regular/info.svg?raw';
import cube from '@phosphor-icons/core/assets/regular/cube.svg?raw';
import ruler from '@phosphor-icons/core/assets/regular/ruler.svg?raw';
import lightning from '@phosphor-icons/core/assets/regular/lightning.svg?raw';
import clock from '@phosphor-icons/core/assets/regular/clock.svg?raw';
import paintBrush from '@phosphor-icons/core/assets/regular/paint-brush-broad.svg?raw';
import shieldCheck from '@phosphor-icons/core/assets/regular/shield-check.svg?raw';
import copy from '@phosphor-icons/core/assets/regular/copy.svg?raw';
import pencil from '@phosphor-icons/core/assets/regular/pencil-simple.svg?raw';
import question from '@phosphor-icons/core/assets/regular/question.svg?raw';
import caretDown from '@phosphor-icons/core/assets/regular/caret-down.svg?raw';
import sliders from '@phosphor-icons/core/assets/regular/sliders-horizontal.svg?raw';
import cornersOut from '@phosphor-icons/core/assets/regular/corners-out.svg?raw';
import phone from '@phosphor-icons/core/assets/regular/phone.svg?raw';

const ICONS = {
  'arrow-right': arrowRight, bag, 'car-profile': carProfile, check, envelope, gauge, instagram, list, lock, search, minus,
  package: pkg, plus, 'sign-out': signOut, trash, truck, user, warning, whatsapp, wrench, x,
  'arrows-clockwise': arrowsClockwise, share: shareNetwork, play, pause, tag, 'arrow-left': arrowLeft, info, cube, ruler,
  lightning, clock, 'paint-brush': paintBrush, 'shield-check': shieldCheck, copy, pencil,
  question, 'caret-down': caretDown, sliders, 'corners-out': cornersOut, phone,
} as const;

export type IconName = keyof typeof ICONS;

export function iconSvg(name: IconName, size = 20, cls = ''): string {
  return ICONS[name].replace('<svg ', `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false" class="${cls}" `);
}
