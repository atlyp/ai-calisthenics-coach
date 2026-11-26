// Browser-side script for the Gym Anywhere end-to-end smoke test (no API key
// needed): the two endpoints are mocked inside the page, everything else is
// the real app. Run with:
//   SMOKE_EVAL="$(cat scripts/gym-e2e.js)" SMOKE_QUERY='?sim' npm run smoke
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
  const log = [];
  const realFetch = window.fetch;
  window.fetch = async (url, opts) => {
    const u = String(url);
    const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (u.endsWith('/api/scan-space')) {
      const body = JSON.parse(opts.body);
      log.push(`scan: ${Math.round((body.image.length * 0.75) / 1024)} KB jpeg`);
      return json({
        location_type: 'park', floor_space: 'large', notes: '', nothing_usable: false,
        equipment: [
          { name: 'horizontal bar', height: 'overhead', load_bearing: true, confidence: 0.9, supports: ['pulling'], safety_note: '' },
          { name: 'trash can', height: 'hip', load_bearing: false, confidence: 0.5, supports: ['pushing'], safety_note: 'Could tip over' },
          { name: 'open floor', height: 'floor', load_bearing: true, confidence: 1, supports: ['core'], safety_note: '' },
        ],
      });
    }
    if (u.endsWith('/api/build-workout')) {
      log.push(`build: ${opts.body}`);
      return json({
        title: 'Park Bar Blast', total_minutes: 10,
        blocks: [
          { name: 'Main', exercises: [
            { name: 'Squats', equipment: 'open floor', sets: 1, reps: '6', rest_seconds: 2, easier: 'Box squats', harder: 'Jump squats', cue: 'Chest up', rep_counter_supported: true, exercise_id: 'squat' },
            { name: 'Side plank', equipment: 'open floor', sets: 1, reps: '20s', rest_seconds: 0, easier: 'Knees down', harder: 'Leg lift', cue: 'Hips high', rep_counter_supported: false, exercise_id: null },
          ] },
        ],
      });
    }
    return realFetch(url, opts);
  };

  $('#gym-btn').click();
  await sleep(2500);
  log.push(`shutter ${$('.shutter')?.disabled ? 'disabled' : 'ready'}`);
  $('.shutter').click();
  await sleep(1200);
  log.push(`review: ${!!$('.gym-photo')}`);
  [...document.querySelectorAll('#gym-body button')].find((b) => b.textContent === 'Use this photo').click();
  await sleep(800);
  log.push(`chips: ${[...document.querySelectorAll('.eq-chip')].map((c) => `${c.textContent}${c.classList.contains('on') ? '+' : '-'}`).join(' | ')}`);
  log.push(`safety: ${$('.safety')?.textContent}`);
  [...document.querySelectorAll('.seg button')].find((b) => b.textContent === '10 min').click();
  $('.big-btn').click();
  await sleep(800);
  log.push(`workout: ${$('#gym-body .hero-banner strong')?.textContent}, exercises ${document.querySelectorAll('.gym-ex').length}`);
  $('.big-btn').click(); // Start
  await sleep(300);
  if ($('#start').textContent !== 'Stop') $('#start').click(); // camera back on
  await sleep(1500);
  log.push(`guided: ${__coach.guided?.title} step ${__coach.guided?.step.label} tracked=${__coach.guided?.tracked}`);
  for (let i = 0; i < 60 && !__coach.guided.finished; i++) {
    if (!__coach.guided.tracked) $('#guide-done').click();
    await sleep(500);
  }
  log.push(`finished: ${__coach.guided.finished} results ${JSON.stringify(__coach.guided.results)}`);
  log.push(`error: ${__coach.error}`);
  return log.join('\n');
})()
