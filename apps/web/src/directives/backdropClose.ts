import type { Directive } from 'vue';

type BackdropElement = HTMLElement & {
  __backdropClose?: () => void;
  __backdropCleanup?: () => void;
};

/**
 * Close only when the same press starts and ends on the backdrop itself.
 * This prevents drag-selecting text inside a dialog and releasing outside
 * from being treated as an outside click.
 */
export const vBackdropClose: Directive<BackdropElement, () => void> = {
  mounted(el, binding) {
    let pressedOnBackdrop = false;

    const onPointerDown = (event: PointerEvent) => {
      pressedOnBackdrop = event.target === el;
    };

    const onPointerUp = (event: PointerEvent) => {
      const shouldClose = pressedOnBackdrop && event.target === el;
      pressedOnBackdrop = false;
      if (shouldClose) el.__backdropClose?.();
    };

    const reset = () => {
      pressedOnBackdrop = false;
    };

    el.__backdropClose = binding.value;
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', reset);
    el.__backdropCleanup = () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', reset);
    };
  },
  updated(el, binding) {
    el.__backdropClose = binding.value;
  },
  unmounted(el) {
    el.__backdropCleanup?.();
    delete el.__backdropClose;
    delete el.__backdropCleanup;
  },
};
