export type Debounced<A extends unknown[]> = ((...args: A) => void) & {
  cancel: () => void;
};

export const debounce = <A extends unknown[]>(
  fn: (...args: A) => void,
  delayMs: number,
): Debounced<A> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = ((...args: A) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, delayMs);
  }) as Debounced<A>;
  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  return debounced;
};
