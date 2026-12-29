const LAST_NIGHT_HEADLINE = "The strangest thing in the sky last night";
const SECOND_LOOK_HEADLINE = "A strange object worth a second look";
const HOURS_36_MS = 36 * 60 * 60 * 1000;

export function leadHeadline({
  sample,
  caseDate,
  now,
}: {
  sample: boolean;
  caseDate: string | undefined;
  now: Date;
}): string {
  if (sample || !caseDate) return SECOND_LOOK_HEADLINE;

  const caseTime = new Date(caseDate).getTime();
  const nowTime = now.getTime();
  if (!Number.isFinite(caseTime) || !Number.isFinite(nowTime)) return SECOND_LOOK_HEADLINE;

  const age = nowTime - caseTime;
  if (age < 0 || age > HOURS_36_MS) return SECOND_LOOK_HEADLINE;

  return LAST_NIGHT_HEADLINE;
}
