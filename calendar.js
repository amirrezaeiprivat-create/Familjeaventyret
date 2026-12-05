(() => {
  const msPerDay = 86400000;
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Stockholm', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const hourFormatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Stockholm', hour:'numeric', hourCycle:'h23'
  });
  const hour = (at = Date.now()) => Number(hourFormatter.format(at));
  const dayKey = (at = Date.now()) => {
    const date = at instanceof Date ? at : new Date(at);
    return Number.isFinite(date.getTime()) ? formatter.format(date) : '';
  };
  // The next date can start after 23, 24 or 25 hours in Stockholm.
  const nextDayStart = (at = Date.now()) => {
    const start = Number(at), today = dayKey(start);
    if (!today) return NaN;
    let low = start, high = start + 26 * 3600000;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (dayKey(middle) === today) low = middle;
      else high = middle;
    }
    return high;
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
  window.familyCalendar = {dayKey, hour, nextDayStart, dayNumber, atDay, keyOfDay, mondayOf, monthDay, longestStreak};
})();
