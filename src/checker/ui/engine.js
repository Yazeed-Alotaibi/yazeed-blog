/* Runs slow jobs in a worker built from the engine script already in the page.
   Where a worker cannot start, the same job runs here instead. */
export const E = window.PM_SCHEDULE;

let worker = null;
let next = 0;
const waiting = new Map();

function start() {
  const source = document.getElementById('engine').textContent;
  const url = URL.createObjectURL(new Blob([source, '\nonmessage=async e=>postMessage({id:e.data.id,...await PM_SCHEDULE.run(e.data.job,e.data.input)});'], { type: 'text/javascript' }));
  worker = new Worker(url);
  worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
  worker.onerror = event => {
    event.preventDefault();
    for (const done of waiting.values()) done({ ok: false, message: 'The check stopped before it finished. The file may be too large for this device.' });
    waiting.clear();
    worker = null;
  };
}

export async function run(job, input) {
  let result;
  try {
    if (!worker) start();
    result = await new Promise((done, stop) => {
      const id = next += 1;
      waiting.set(id, done);
      try { worker.postMessage({ id, job, input }); } catch (error) { waiting.delete(id); stop(error); }
    });
  } catch {
    result = await E.run(job, input);
  }
  if (result.ok) return result.value;
  if (result.detail) console.error(result.detail);
  throw new E.ScheduleError(result.message);
}

/* Stop a read in progress. The worker goes with it and restarts when needed. */
export function cancel() {
  worker?.terminate();
  worker = null;
  for (const done of waiting.values()) done({ ok: false, message: 'Stopped.' });
  waiting.clear();
}

export function save(content, name, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const saveSheet = (sheet, name, title) => save(E.xlsx.build(sheet, { title }), name + '.xlsx');
export const fileName = text => text.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'schedule';
