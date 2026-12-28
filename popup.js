const $ = id => document.getElementById(id);
let state;
const save = done => chrome.storage.local.set({ omnifill_state: state }, done);

chrome.storage.local.get('omnifill_state', r => {
  state = { questions: [], candidates: [], activeCandidateId: null, autoFillEnabled: true, ...r.omnifill_state };
  $('candidate').replaceChildren(...state.candidates.map(c => new Option(c.name || 'Unnamed candidate', c.id)));
  $('candidate').value = state.activeCandidateId ?? '';
  $('auto').checked = state.autoFillEnabled;
  const ready = state.candidates.length && state.questions.length;
  $('candidate').disabled = !state.candidates.length;
  $('fill').disabled = !ready;
  if (!ready) $('status').textContent = 'Add a question and a candidate in the dashboard first.';
});

$('candidate').addEventListener('change', () => { state.activeCandidateId = $('candidate').value; save(); });
$('auto').addEventListener('change', () => { state.autoFillEnabled = $('auto').checked; save(); });
$('dashboard').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('fill').addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    chrome.tabs.sendMessage(tab.id, { type: 'omnifill_fill' }, reply => {
      $('status').textContent = chrome.runtime.lastError || !reply
        ? 'Open a Google Form, or reload it, then try again.'
        : `Matched ${reply.matched} question(s). Check the form before submitting.`;
    });
  });
});
