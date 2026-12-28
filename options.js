const TYPES = { text: 'Short text', long: 'Paragraph', email: 'Email', phone: 'Phone', number: 'Number', date: 'Date', choice: 'Choice / dropdown', checkbox: 'Checkboxes' };
const EMPTY = { questions: [], candidates: [], activeCandidateId: null, autoFillEnabled: true };
const $ = id => document.getElementById(id);
const uid = p => `${p}_${crypto.randomUUID()}`;
let state = { ...EMPTY };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function save() {
  chrome.storage.local.set({ omnifill_state: state }, () => {
    $('status').textContent = chrome.runtime.lastError ? `Not saved: ${chrome.runtime.lastError.message}` : 'Saved';
  });
}
const active = () => state.candidates.find(c => c.id === state.activeCandidateId);

function problem(type, v) {
  if (!v) return '';
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address.';
  if (type === 'phone' && !/^\+?[\d\s()-]{7,20}$/.test(v)) return 'Enter a valid phone number.';
  if (type === 'number' && !Number.isFinite(Number(v))) return 'Enter a number, such as 8.7.';
  return '';
}

function renderQuestions() {
  const rows = state.questions.map(q => {
    const label = el('input', { value: q.label, placeholder: 'Question, e.g. Full Name', ariaLabel: 'Question' });
    const key = el('input', { value: q.key, placeholder: 'Key (optional)', ariaLabel: 'Key' });
    const type = el('select', { ariaLabel: 'Answer type' }, ...Object.entries(TYPES).map(([v, t]) => new Option(t, v)));
    type.value = q.type;
    const remove = el('button', { className: 'danger', textContent: 'Delete' });
    label.addEventListener('input', () => { q.label = label.value; save(); });
    label.addEventListener('change', renderAnswers);
    key.addEventListener('input', () => { q.key = key.value; save(); });
    type.addEventListener('change', () => { q.type = type.value; save(); renderAnswers(); });
    remove.addEventListener('click', () => {
      if (!confirm(`Delete "${q.label || 'this question'}" and its answers?`)) return;
      state.questions = state.questions.filter(x => x !== q);
      state.candidates.forEach(c => delete c.answers[q.id]);
      save(); render();
    });
    return el('div', { className: 'row' }, label, key, type, remove);
  });
  $('questions').replaceChildren(...(rows.length ? rows : [el('p', { textContent: 'Add your first question to get started.' })]));
}

function renderAnswers() {
  const c = active();
  $('candidate').replaceChildren(...state.candidates.map(x => new Option(x.name || 'Unnamed candidate', x.id)));
  $('candidate').value = state.activeCandidateId ?? '';
  $('candidate').disabled = $('deleteCandidate').disabled = !c;
  if (!c) return $('answers').replaceChildren(el('p', { textContent: 'Add your first candidate to enter answers.' }));

  const name = el('input', { value: c.name });
  name.addEventListener('input', () => {
    c.name = name.value;
    $('candidate').selectedOptions[0].textContent = name.value || 'Unnamed candidate';
    save();
  });
  const fields = state.questions.map(q => {
    const input = q.type === 'long' ? el('textarea', { rows: 3 }) : el('input', { type: q.type === 'date' ? 'date' : 'text' });
    input.value = c.answers[q.id] ?? '';
    if (q.type === 'checkbox') input.placeholder = 'Separate choices with ;';
    const error = el('small', { className: 'error', textContent: problem(q.type, input.value) });
    input.addEventListener('input', () => {
      c.answers[q.id] = input.value;
      error.textContent = problem(q.type, input.value.trim());
      save();
    });
    return el('label', { className: 'field' }, q.label || 'Untitled question', input, error);
  });
  $('answers').replaceChildren(el('label', { className: 'field' }, 'Profile name', name), ...fields);
}
function render() { renderQuestions(); renderAnswers(); }

$('addQuestion').addEventListener('click', () => {
  state.questions.push({ id: uid('q'), label: '', key: '', type: 'text' });
  save(); render();
  $('questions').lastElementChild.querySelector('input').focus();
});
$('addCandidate').addEventListener('click', () => {
  const c = { id: uid('cand'), name: `Candidate ${state.candidates.length + 1}`, answers: {} };
  state.candidates.push(c);
  state.activeCandidateId = c.id;
  save(); renderAnswers();
});
$('deleteCandidate').addEventListener('click', () => {
  if (!confirm(`Delete "${active().name}"?`)) return;
  state.candidates = state.candidates.filter(c => c.id !== state.activeCandidateId);
  state.activeCandidateId = state.candidates[0]?.id ?? null;
  save(); renderAnswers();
});
$('candidate').addEventListener('change', () => { state.activeCandidateId = $('candidate').value; save(); renderAnswers(); });

chrome.storage.local.get('omnifill_state', r => { state = { ...EMPTY, ...r.omnifill_state }; render(); });
chrome.storage.onChanged.addListener((changes, area) => {
  // Adopt popup edits only while this page is in the background, so typing is never overwritten.
  if (area !== 'local' || !changes.omnifill_state || document.hasFocus()) return;
  state = { ...EMPTY, ...changes.omnifill_state.newValue };
  render();
});
