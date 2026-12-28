(() => {
  const norm = s => String(s ?? '').toLowerCase().replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/[^\p{L}\p{M}\p{N}+#.]+/gu, ' ').trim();
  const ALIASES = [
    ['name', 'full name', 'fullname', 'student name', 'candidate name'],
    ['email', 'e mail', 'email address', 'email id', 'mail id'],
    ['phone', 'phone number', 'mobile', 'mobile number', 'contact number', 'whatsapp number'],
    ['cgpa', 'gpa'],
    ['size', 't shirt size', 'tshirt size'],
    ['branch', 'department', 'stream']
  ];
  const QUALIFIERS = ['father', 'mother', 'parent', 'guardian', 'college', 'school', 'company', 'team', 'event', 'project',
    'branch', 'bank', 'user', 'friend', 'reference', 'emergency', 'alternate', 'first', 'last', 'middle'];
  const SIZES = { xs: 'extra small', s: 'small', m: 'medium', l: 'large', xl: 'extra large', xxl: 'double extra large' };

  function match(title, entries) {
    const t = ` ${norm(title)} `;
    const scored = entries.map(e => {
      const own = [norm(e.label), norm(e.key.replace(/_/g, ' '))].filter(Boolean);
      const names = new Set(own);
      ALIASES.filter(g => own.some(n => g.includes(n))).forEach(g => g.forEach(n => names.add(n)));
      let score = 0;
      for (const n of names) {
        if (t === ` ${n} `) score = 1000;
        else if (t.includes(` ${n} `) && !t.replace(` ${n} `, ' ').split(' ').some(w => QUALIFIERS.includes(w))) score = Math.max(score, n.length);
      }
      return { e, score };
    }).filter(x => x.score).sort((a, b) => b.score - a.score);
    return scored.length && scored[0].score !== scored[1]?.score ? scored[0].e : null;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const same = (option, answer) => {
    const o = norm(option), a = norm(answer);
    return !!o && (o === a || o === SIZES[a] || SIZES[o] === a);
  };
  const optionText = n => n.getAttribute('data-value') || n.getAttribute('data-answer-value') || n.getAttribute('aria-label') || n.textContent;
  const checked = n => n.getAttribute('aria-checked') === 'true';
  const flag = block => { block.style.outline = '2px solid #d93025'; };

  function setText(input, value) {
    const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    input.focus();
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  }

  async function fillBlock(block, entry) {
    const value = entry.value;
    block.style.outline = '';
    const listbox = block.querySelector('[role="listbox"]');
    const radios = [...block.querySelectorAll('[role="radio"]')];
    const boxes = [...block.querySelectorAll('[role="checkbox"]')];
    if (listbox) {
      if (!value) return flag(block);
      listbox.click();
      await sleep(400);
      const option = [...block.querySelectorAll('[role="option"]')].find(o => o.getClientRects().length && same(optionText(o), value));
      if (option) option.click();
      else { document.body.click(); flag(block); }
      await sleep(400);
    } else if (radios.length) {
      if (block.querySelectorAll('[role="radiogroup"]').length > 1) return flag(block); // grid
      const hit = radios.find(r => same(optionText(r), value));
      if (!hit) flag(block);
      else if (!checked(hit)) hit.click();
    } else if (boxes.length) {
      const whole = boxes.some(b => same(optionText(b), value));
      const wants = (whole ? [value] : value.split(';')).filter(w => w.trim());
      for (const box of boxes) {
        if (checked(box) !== wants.some(w => same(optionText(box), w))) box.click();
      }
      if (wants.some(w => !boxes.some(b => same(optionText(b), w)))) flag(block);
    } else {
      const inputs = block.querySelectorAll('input:not([type="hidden"]), textarea');
      if (inputs.length !== 1) return flag(block);
      setText(inputs[0], entry.type === 'phone' ? value.replace(/[^\d+]/g, '') : value);
      await sleep(250);
      if (block.querySelector('[role="alert"]')?.textContent.trim()) flag(block);
    }
  }

  let entries = [], filling = false;
  let done = new WeakSet();
  const touched = new WeakSet();
  let queue = Promise.resolve();

  function toEntries(state) {
    const c = state?.candidates?.find(x => x.id === state.activeCandidateId);
    if (!c) return [];
    return state.questions.map(q => ({ label: q.label || '', key: q.key || '', type: q.type, value: String(c.answers?.[q.id] ?? '').trim() }));
  }

  async function fillPage() {
    let matched = 0;
    const mail = entries.find(e => e.type === 'email' && e.value);
    for (const input of document.querySelectorAll('input[type="email"]')) {
      if (mail && !done.has(input) && !input.closest('[role="listitem"]')) {
        done.add(input); setText(input, mail.value); matched++;
      }
    }
    for (const block of document.querySelectorAll('[role="listitem"]')) {
      const heading = block.querySelector('[role="heading"]');
      if (!heading || done.has(block)) continue;
      done.add(block);
      const entry = match(heading.textContent, entries);
      // An empty answer only clears a field that OmniFill filled earlier.
      if (!entry || (!entry.value && !touched.has(block))) continue;
      touched.add(block);
      matched++;
      await fillBlock(block, entry);
    }
    return matched;
  }
  const schedule = () => (queue = queue.then(fillPage).catch(err => { console.warn('OmniFill:', err); return 0; }));

  chrome.storage.local.get('omnifill_state', ({ omnifill_state }) => {
    if (!omnifill_state?.autoFillEnabled) return;
    entries = toEntries(omnifill_state);
    filling = true;
    schedule();
  });

  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (filling) schedule(); }, 300);
  }).observe(document.body, { childList: true, subtree: true });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.omnifill_state?.newValue?.autoFillEnabled === false) filling = false;
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.type !== 'omnifill_fill') return;
    chrome.storage.local.get('omnifill_state', ({ omnifill_state }) => {
      entries = toEntries(omnifill_state);
      filling = true; // later pages of this form use the same candidate
      done = new WeakSet();
      schedule().then(matched => reply({ matched }));
    });
    return true;
  });
})();
