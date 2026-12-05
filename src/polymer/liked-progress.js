import { element } from './dom.js';

export function createLikedProgress({ cancelLabel, onCancel }) {
  let root, text, progress, frame, reveal, value;
  function render() {
    frame = undefined;
    if (!value) return;
    if (!root) {
      text = element('span', { role:'status', 'aria-live':'polite' });
      progress = element('progress', { max:1, value:0 });
      const cancel = element('button', { type:'button' }, cancelLabel());
      cancel.addEventListener('click', onCancel);
      root = element('div', { class:'msfy-liked-progress', role:'group' }, text, cancel, progress);
      document.body.append(root);
    }
    text.textContent = `${value.label} ${value.done} / ${value.total}`;
    progress.max = Math.max(1, value.total);
    progress.value = value.done;
    progress.setAttribute('aria-label', value.label);
  }
  function hide() {
    cancelAnimationFrame(frame);
    clearTimeout(reveal);
    frame = reveal = value = undefined;
    root?.remove();
    root = text = progress = undefined;
  }
  return {
    show(label, done, total) {
      value = { label, done, total };
      if (!root && !reveal && !frame) {
        reveal = setTimeout(() => { reveal = undefined; frame = requestAnimationFrame(render); }, 180);
      } else if (root && !frame) frame = requestAnimationFrame(render);
    },
    hide,
    destroy:hide,
  };
}
