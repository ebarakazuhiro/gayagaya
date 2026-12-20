/** 締め切りまでの残りを、切り上げた秒数で。過ぎたら `timesUp` (終わりの文)。 */
export const countdownLabel = (closesAt: number, now: number, timesUp: string): string => {
  const seconds = Math.ceil((closesAt - now) / 1000);
  return seconds > 0 ? String(seconds) : timesUp;
};
