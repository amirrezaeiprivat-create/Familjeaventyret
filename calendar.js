(() => {
  const msPerDay = 86400000;
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Stockholm', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const dayKey = (at = Date.now()) => {
    const date = at instanceof Date ? at : new Date(at);
    return Number.isFinite(date.getTime()) ? formatter.format(date) : '';
  };
  // Calendar days, not elapsed 24-hour intervals, even when DST changes.
  const dayNumber = (at) => {
    const key = dayKey(at);
    return key ? Date.parse(key + 'T00:00:00Z') / msPerDay : NaN;
  };
  const atDay = (day) => new Date(day * msPerDay);
  const keyOfDay = (day) => atDay(day).toISOString().slice(0, 10);
  const mondayOf = (day) => day - ((atDay(day).getUTCDay() + 6) % 7);
  const monthDay = (year, month, day = 1) => Date.UTC(year, month, day) / msPerDay;
  const longestStreak = (timestamps) => {
    const days = [...new Set(timestamps.filter(at => at != null).map(dayNumber).filter(Number.isFinite))].sort((a,b) => a-b);
    let previous, run = 0, best = 0;
    for (const day of days) {
      run = previous + 1 === day ? run + 1 : 1;
      best = Math.max(best, run);
      previous = day;
    }
    return best;
  };
  window.familyCalendar = {dayKey, dayNumber, atDay, keyOfDay, mondayOf, monthDay, longestStreak};
})();
