// Localens parity helpers: weekly hours, rating targets, distance, search context,
// popular times and the review-request prompt state machine.
// Clean-room implementation with no third-party code.

(function (root) {
  'use strict';

  const clean = (value) => String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();

  const toNum = (value) => {
    if (value == null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };

  const round2 = (value) => Math.round(value * 100) / 100;

  function validCoord(value) {
    if (!value || typeof value !== 'object') return null;
    const lat = toNum(value.lat);
    const lng = toNum(value.lng);
    if (lat == null || lng == null) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng };
  }

  function isAlwaysOpen(text) {
    return /^(?:open\s*)?24\s*(?:hours?|hrs?)$/i.test(text)
      || /^(?:open\s*)?24\s*\/\s*7$/i.test(text);
  }

  function isClosed(text) {
    return /^closed\b/i.test(text);
  }

  function toMinutes(hour, minute, meridiem) {
    let h = Number(hour);
    const m = minute == null ? 0 : Number(minute);
    if (!Number.isFinite(h) || !Number.isFinite(m) || m < 0 || m > 59) return null;

    if (meridiem) {
      if (h < 1 || h > 12) return null;
      const pm = /^p/i.test(meridiem);
      if (h === 12) h = pm ? 12 : 0;
      else if (pm) h += 12;
    } else {
      if (h === 24) {
        if (m !== 0) return null;
      } else if (h < 0 || h > 23) {
        return null;
      }
    }

    return h * 60 + m;
  }

  function parseRangeHours(text) {
    const normalized = clean(text)
      .replace(/\bnoon\b/gi, '12 PM')
      .replace(/\bmidnight\b/gi, '12 AM');

    const match = normalized.match(
      /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:–|—|-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i,
    );
    if (!match) return null;

    const startHour = Number(match[1]);
    const startMinute = match[2] == null ? null : Number(match[2]);
    const endHour = Number(match[4]);
    const endMinute = match[5] == null ? null : Number(match[5]);

    const hadStartMeridiem = Boolean(match[3]);
    const hadEndMeridiem = Boolean(match[6]);

    let startMeridiem = match[3] || null;
    let endMeridiem = match[6] || null;

    if (startMeridiem && !endMeridiem) {
      endMeridiem = startMeridiem;
      const start = toMinutes(startHour, startMinute, startMeridiem);
      const end = toMinutes(endHour, endMinute, endMeridiem);
      if (start != null && end != null && end <= start) {
        endMeridiem = /^p/i.test(startMeridiem) ? 'AM' : 'PM';
      }
    } else if (!startMeridiem && endMeridiem) {
      startMeridiem = endMeridiem;
      const start = toMinutes(startHour, startMinute, startMeridiem);
      const end = toMinutes(endHour, endMinute, endMeridiem);
      if (start != null && end != null && start >= end) {
        startMeridiem = /^p/i.test(endMeridiem) ? 'AM' : 'PM';
      }
    }

    let start = toMinutes(startHour, startMinute, startMeridiem);
    let end = toMinutes(endHour, endMinute, endMeridiem);
    if (start == null || end == null) return null;

    if (!hadStartMeridiem && !hadEndMeridiem
      && end <= start && startHour < 12 && endHour < 12) {
      end += 12 * 60;
    }

    let duration = end - start;
    if (duration < 0) duration += 24 * 60;

    return duration / 60;
  }

  function parseDayHours(value) {
    if (value == null) return null;
    const text = clean(value);
    if (!text) return null;
    if (isClosed(text)) return 0;
    if (isAlwaysOpen(text)) return 24;

    const slots = text.split(/[,·•;]+|&/).map(clean).filter(Boolean);
    let total = 0;
    let usable = false;

    for (const slot of slots) {
      if (isClosed(slot)) {
        usable = true;
        continue;
      }
      if (isAlwaysOpen(slot)) {
        total += 24;
        usable = true;
        continue;
      }
      const hours = parseRangeHours(slot);
      if (hours == null) continue;
      total += hours;
      usable = true;
    }

    return usable ? total : null;
  }

  function parseRangeBounds(text) {
    const normalized = clean(text)
      .replace(/\bnoon\b/gi, '12 PM')
      .replace(/\bmidnight\b/gi, '12 AM');

    const match = normalized.match(
      /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:–|—|-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i,
    );
    if (!match) return null;

    const startHour = Number(match[1]);
    const startMinute = match[2] == null ? null : Number(match[2]);
    const endHour = Number(match[4]);
    const endMinute = match[5] == null ? null : Number(match[5]);

    const hadStartMeridiem = Boolean(match[3]);
    const hadEndMeridiem = Boolean(match[6]);

    let startMeridiem = match[3] || null;
    let endMeridiem = match[6] || null;

    if (startMeridiem && !endMeridiem) {
      endMeridiem = startMeridiem;
      const start = toMinutes(startHour, startMinute, startMeridiem);
      const end = toMinutes(endHour, endMinute, endMeridiem);
      if (start != null && end != null && end <= start) {
        endMeridiem = /^p/i.test(startMeridiem) ? 'AM' : 'PM';
      }
    } else if (!startMeridiem && endMeridiem) {
      startMeridiem = endMeridiem;
      const start = toMinutes(startHour, startMinute, startMeridiem);
      const end = toMinutes(endHour, endMinute, endMeridiem);
      if (start != null && end != null && start >= end) {
        startMeridiem = /^p/i.test(endMeridiem) ? 'AM' : 'PM';
      }
    }

    let start = toMinutes(startHour, startMinute, startMeridiem);
    let end = toMinutes(endHour, endMinute, endMeridiem);
    if (start == null || end == null) return null;

    if (!hadStartMeridiem && !hadEndMeridiem
      && end <= start && startHour < 12 && endHour < 12) {
      end += 12 * 60;
    }

    if (end < start) end += 24 * 60;
    return { start, end };
  }

  function parseDayRanges(value) {
    if (value == null) return null;
    const text = clean(Array.isArray(value) ? value.join(', ') : value);
    if (!text) return null;
    if (isClosed(text)) return [];
    if (isAlwaysOpen(text)) return [{ start: 0, end: 24 * 60 }];

    const slots = text.split(/[,·•;]+|&/).map(clean).filter(Boolean);
    const ranges = [];
    let usable = false;

    for (const slot of slots) {
      if (isClosed(slot)) {
        usable = true;
        continue;
      }
      if (isAlwaysOpen(slot)) {
        ranges.push({ start: 0, end: 24 * 60 });
        usable = true;
        continue;
      }
      const range = parseRangeBounds(slot);
      if (!range) continue;
      ranges.push(range);
      usable = true;
    }

    return usable ? ranges : null;
  }

  const WEEKDAYS = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
  ];

  function zonedNow(timezone, nowMs) {
    const options = {
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    };
    const zone = clean(timezone);
    if (zone) options.timeZone = zone;

    const parts = new Intl.DateTimeFormat('en-US', options).formatToParts(new Date(nowMs));
    let weekday = '';
    let hour = null;
    let minute = null;

    for (const part of parts) {
      if (part.type === 'weekday') weekday = part.value;
      else if (part.type === 'hour') hour = Number(part.value);
      else if (part.type === 'minute') minute = Number(part.value);
    }

    if (!weekday || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    const dayIndex = WEEKDAYS.findIndex((day) => day.toLowerCase() === weekday.toLowerCase());
    if (dayIndex < 0) return null;

    if (hour === 24) hour = 0;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { dayIndex, minutes: hour * 60 + minute };
  }

  function dayRow(table, dayName) {
    const target = clean(dayName).toLowerCase();
    const short = target.slice(0, 3);

    for (const row of table) {
      if (!row || typeof row !== 'object') continue;
      const value = clean(row.day).toLowerCase().replace(/\.$/, '');
      if (value === target || value === short) return row;
    }

    return null;
  }

  function formatClock(minutes) {
    const total = ((minutes % (24 * 60)) + (24 * 60)) % (24 * 60);
    const hour = Math.floor(total / 60);
    const minute = total % 60;
    const suffix = hour < 12 ? 'AM' : 'PM';
    let displayHour = hour % 12;
    if (displayHour === 0) displayHour = 12;
    const paddedMinute = String(minute).padStart(2, '0');
    return minute ? `${displayHour}:${paddedMinute} ${suffix}` : `${displayHour} ${suffix}`;
  }

  function openNow(place, nowMs) {
    const unknown = { state: null, label: 'Hours unknown' };

    try {
      const table = place && Array.isArray(place.hoursTable) ? place.hoursTable : null;
      if (!table || !table.length) return unknown;

      const time = nowMs == null ? Date.now() : Number(nowMs);
      if (!Number.isFinite(time)) return unknown;

      const now = zonedNow(place.timezone, time);
      if (!now) return unknown;

      const row = dayRow(table, WEEKDAYS[now.dayIndex]);
      if (!row) return unknown;

      const todayRanges = parseDayRanges(row.hours);
      if (!todayRanges) return unknown;

      let end = null;
      for (const range of todayRanges) {
        if (now.minutes >= range.start && now.minutes < range.end) {
          end = range.end;
          break;
        }
      }

      if (end == null) {
        const yesterday = WEEKDAYS[(now.dayIndex + WEEKDAYS.length - 1) % WEEKDAYS.length];
        const yesterdayRow = dayRow(table, yesterday);
        const yesterdayRanges = yesterdayRow ? parseDayRanges(yesterdayRow.hours) : null;

        if (yesterdayRanges) {
          for (const range of yesterdayRanges) {
            if (range.end <= 24 * 60) continue;
            const spill = range.end - 24 * 60;
            if (now.minutes < spill) {
              end = spill;
              break;
            }
          }
        }
      }

      if (end == null) return { state: 'closed', label: 'Closed now' };
      if (end >= 24 * 60) return { state: 'open', label: 'Open 24 hours' };
      return { state: 'open', label: `Open until ${formatClock(end)}` };
    } catch (error) {
      return unknown;
    }
  }

  function dayKey(day, index) {
    return day == null || day === '' ? `row:${index}` : clean(day).toLowerCase();
  }

  // `total` is hours per week and `days` is the number of day rows that produced
  // usable hours data. A Closed row is usable and contributes 0 hours.
  function weeklyHours(place) {
    const table = place && Array.isArray(place.hoursTable) ? place.hoursTable : null;
    if (!table || !table.length) return null;

    let total = 0;
    let anyUsable = false;
    const keys = new Set();

    table.forEach((row, index) => {
      if (!row || typeof row !== 'object') return;
      const raw = Array.isArray(row.hours) ? row.hours.join(', ') : row.hours;
      const hours = parseDayHours(raw);
      if (hours == null) return;
      anyUsable = true;
      total += hours;
      keys.add(dayKey(row.day, index));
    });

    if (!anyUsable) return null;
    return { total: round2(total), days: keys.size };
  }

  function ratingSteps(place, count = 5) {
    const rating = toNum(place && place.rating);
    const reviews = toNum(place && place.reviewCount);
    const limitValue = count === undefined ? 5 : toNum(count);
    const limit = limitValue == null ? 0 : Math.max(0, Math.floor(limitValue));

    if (rating == null || reviews == null || reviews <= 0) return [];
    if (rating < 0 || rating >= 5 || limit === 0) return [];

    const steps = [];
    for (let step = 1; step <= 50 && steps.length < limit; step += 1) {
      const target = Math.round((rating + step * 0.1) * 10) / 10;
      if (target <= rating + 1e-9) continue;
      if (target >= 5 - 1e-9) break;

      const needed = Math.ceil((reviews * (target - rating)) / (5 - target) - 1e-9);
      if (!Number.isFinite(needed)) continue;
      steps.push({ target, needed: Math.max(0, needed) });
    }

    return steps;
  }

  function scoreLabel(score) {
    const value = toNum(score);
    if (value == null) return { label: '—', tone: 'muted' };
    if (value >= 90) return { label: 'Perfect', tone: 'ok' };
    if (value >= 75) return { label: 'Great', tone: 'ok' };
    if (value >= 60) return { label: 'Good', tone: 'warn' };
    if (value >= 45) return { label: 'Fair', tone: 'warn' };
    return { label: 'Poor', tone: 'bad' };
  }

  function distanceKm(a, b) {
    const from = validCoord(a);
    const to = validCoord(b);
    if (!from || !to) return null;

    const rad = (value) => (value * Math.PI) / 180;
    const dLat = rad(to.lat - from.lat);
    const dLng = rad(to.lng - from.lng);
    const value = Math.sin(dLat / 2) ** 2
      + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;

    return 2 * 6371 * Math.asin(Math.sqrt(value));
  }

  function searchCenter(url) {
    const text = String(url == null ? '' : url);

    const at = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (at) {
      const center = validCoord({ lat: at[1], lng: at[2] });
      if (center) return center;
    }

    const place = text.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
    if (place) {
      return validCoord({ lat: place[1], lng: place[2] });
    }

    return null;
  }

  function placeDistance(place, search) {
    if (!place) return null;

    const from = validCoord(place.coords)
      || searchCenter(place.url || '');
    const to = validCoord(search && search.center)
      || searchCenter((search && search.url) || '');

    if (!from || !to) return null;
    return distanceKm(from, to);
  }

  function normName(value) {
    return clean(value).toLowerCase();
  }

  function adRank(place, search) {
    const ads = search && Array.isArray(search.ads) ? search.ads : null;
    const target = normName(place && place.name);
    if (!ads || !target) return null;

    for (let index = 0; index < ads.length; index += 1) {
      const ad = ads[index];
      if (ad == null) continue;

      let name = '';
      let rank = index + 1;

      if (typeof ad === 'string') {
        name = normName(ad);
      } else if (typeof ad === 'object') {
        name = normName(ad.name);
        const explicit = toNum(ad.rank);
        if (explicit != null && explicit > 0) rank = Math.floor(explicit);
      } else {
        continue;
      }

      if (name && name === target) return rank;
    }

    return null;
  }

  function businessType(place) {
    const address = place && place.address != null ? clean(place.address) : '';
    if (!place || place.serviceArea || !address) return 'Service-area business';
    return 'Storefront';
  }

  function popularDays(place) {
    const rows = place && Array.isArray(place.popularTimes) ? place.popularTimes : null;
    if (!rows) return [];

    const byDay = new Map();

    rows.forEach((entry) => {
      if (!entry || typeof entry !== 'object') return;

      const day = toNum(entry.day);
      if (day == null || !Number.isInteger(day) || day < 1 || day > 7) return;
      if (byDay.has(day)) return;
      if (!Array.isArray(entry.hours)) return;

      const hours = entry.hours.map((item) => {
        if (!item || typeof item !== 'object') return null;
        const hour = toNum(item.hour);
        const busy = toNum(item.busy);
        if (hour == null || hour < 0 || hour > 24) return null;
        if (busy == null) return null;
        return { hour, busy, text: clean(item.text) };
      }).filter(Boolean);

      if (!hours.length) return;
      byDay.set(day, { day, hours });
    });

    return [...byDay.values()].sort((a, b) => a.day - b.day);
  }

  function popularPeak(day) {
    let hours = null;
    if (Array.isArray(day)) hours = day;
    else if (day && typeof day === 'object' && Array.isArray(day.hours)) hours = day.hours;
    if (!hours || !hours.length) return null;

    let peak = null;
    let peakBusy = -Infinity;

    for (const entry of hours) {
      if (!entry || typeof entry !== 'object') continue;
      const hour = toNum(entry.hour);
      const busy = toNum(entry.busy);
      if (hour == null || busy == null) continue;
      if (busy > peakBusy) {
        peakBusy = busy;
        peak = entry;
      }
    }

    return peak;
  }

  const PROMPT_VIEW_THRESHOLD = 3;
  const PROMPT_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

  function parseWhen(value) {
    if (value == null || value === '') return null;
    if (value instanceof Date) {
      const time = value.getTime();
      return Number.isFinite(time) ? time : null;
    }
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const time = Date.parse(String(value));
    return Number.isFinite(time) ? time : null;
  }

  // Prompt semantics: `opens` panel-open events are added to the lifetime view count.
  // The prompt is eligible once the lifetime count reaches 3, unless the user marked
  // it done/never or a previous "later" snooze (`laterUntil`) is still in the future.
  // Showing the prompt starts a fresh 3-day snooze so it does not show on every open.
  // `laterUntil` is stored as an ISO timestamp when this function creates it.
  function reviewPromptState(saved, opens) {
    const state = saved && typeof saved === 'object' ? saved : {};

    const priorViews = toNum(state.views);
    const views = Math.max(0, Math.floor(priorViews == null ? 0 : priorViews));

    const openedValue = toNum(opens);
    const delta = opens == null || openedValue == null
      ? 1
      : Math.max(0, Math.floor(openedValue));
    const nextViews = views + delta;

    const done = Boolean(state.done);
    const never = Boolean(state.never);
    const laterUntil = parseWhen(state.laterUntil);
    const now = Date.now();
    const snoozed = laterUntil != null && laterUntil > now;

    const show = !done && !never && !snoozed
      && nextViews >= PROMPT_VIEW_THRESHOLD;

    const next = {
      ...state,
      views: nextViews,
      done,
      never,
      laterUntil: state.laterUntil == null ? null : state.laterUntil,
    };

    if (show) {
      next.laterUntil = new Date(now + PROMPT_SNOOZE_MS).toISOString();
    }

    return { show, next };
  }

  const api = {
    weeklyHours,
    ratingSteps,
    scoreLabel,
    openNow,
    distanceKm,
    searchCenter,
    placeDistance,
    adRank,
    businessType,
    popularDays,
    popularPeak,
    reviewPromptState,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalensParity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
