import type { PbControl } from "./controls.js";

interface MobileControlsProps {
  enabled: boolean;
  plungerHeld: boolean;
  onPress: (control: PbControl, source: string) => void;
  onRelease: (source: string) => void;
  onPause: () => void;
}

/**
 * Big touch buttons: left flipper, launch (hold to charge, release to fire), right flipper.
 * Pointer events cover touch, mouse and pens; each finger is its own source, so both flippers
 * can be held at once, and a cancelled / lost pointer always releases its button.
 */
export const MobileControls = ({ enabled, plungerHeld, onPress, onRelease, onPause }: MobileControlsProps) => {
  const hold = (control: PbControl) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      onPress(control, `btn-${control}-${e.pointerId}`);
    },
    onPointerUp: (e: React.PointerEvent) => onRelease(`btn-${control}-${e.pointerId}`),
    onPointerCancel: (e: React.PointerEvent) => onRelease(`btn-${control}-${e.pointerId}`),
    onLostPointerCapture: (e: React.PointerEvent) => onRelease(`btn-${control}-${e.pointerId}`),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  return (
    <div className={`pb-touch${enabled ? "" : " pb-touch--disabled"}`} aria-label="Сенсорне керування">
      <button type="button" className="pb-btn pb-btn--flipper" aria-label="Лівий фліпер" {...hold("left")}>◤</button>
      <div className="pb-touch__middle">
        <button type="button" className={`pb-btn pb-btn--launch${plungerHeld ? " pb-btn--charging" : ""}`} aria-label="Запуск кульки" {...hold("plunger")}>
          Пуск
        </button>
        <button type="button" className="pb-btn pb-btn--small" aria-label="Пауза" onClick={onPause}>❚❚</button>
      </div>
      <button type="button" className="pb-btn pb-btn--flipper" aria-label="Правий фліпер" {...hold("right")}>◥</button>
      <p className="pb-touch__hint">Утримуйте «Пуск» і відпустіть · торкання лівої / правої половини столу — фліпери</p>
    </div>
  );
};
