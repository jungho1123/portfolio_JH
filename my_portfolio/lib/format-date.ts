let koreanDate: Intl.DateTimeFormat | undefined;

export function formatDate(value: string | Date | null) {
  if (!value) return "";
  koreanDate ??= new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return koreanDate.format(new Date(value));
}
