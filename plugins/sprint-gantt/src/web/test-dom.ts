// What jsdom leaves out and the gantt needs: modal dialogs, a container
// width, pointer capture, scrolling, and element boxes. SVG shapes report the box their
// x/y/width/height attributes draw; everything else sits at the origin.
export function installDom(width = 1280) {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  proto.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };

  globalThis.ResizeObserver = class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      this.callback(
        [{ target, contentRect: { width } } as unknown as ResizeObserverEntry],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  };

  Element.prototype.setPointerCapture = () => {};
  Element.prototype.scrollBy = function scrollBy(
    this: Element,
    options?: ScrollToOptions | number,
  ) {
    if (typeof options === "object") this.scrollLeft += options.left ?? 0;
  };
  Element.prototype.getBoundingClientRect = function box(this: Element) {
    const n = (name: string) => Number(this.getAttribute(name) ?? 0);
    const shape = this.tagName.toLowerCase() === "rect";
    const [x, y, w, h] = shape
      ? [n("x"), n("y"), n("width"), n("height")]
      : [0, 0, 0, 0];
    return {
      x,
      y,
      left: x,
      top: y,
      width: w,
      height: h,
      right: x + w,
      bottom: y + h,
      toJSON() {},
    } as DOMRect;
  };
}
