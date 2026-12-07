// Server-side IMS QTI 2.1 XML Parser (Zero dependencies)

function decodeEntities(str) {
  return (str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}

function cleanHtml(raw) {
  return decodeEntities((raw || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cleanBracketedWord(w) {
  return (w || '').replace(/[{}]/g, '').trim();
}

function getAttr(tagStr, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']*)["']`, 'i');
  const m = tagStr.match(re);
  return m ? decodeEntities(m[1]) : '';
}

function findAllTags(xml, tagName) {
  const re = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) {
    out.push({ attrs: m[1] || '', inner: m[2] || '', full: m[0] });
  }
  return out;
}

function findAllSelfOrOpenTags(xml, tagName) {
  const re = new RegExp(`<${tagName}\\b([^>]*)\\/?>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) {
    out.push({ attrs: m[1] || '', full: m[0] });
  }
  return out;
}

function getCorrectValues(xmlSegment) {
  const crBlocks = findAllTags(xmlSegment, 'correctResponse');
  const vals = [];
  for (const b of crBlocks) {
    for (const v of findAllTags(b.inner, 'value')) {
      const txt = decodeEntities(v.inner).trim();
      if (txt) vals.push(txt);
    }
  }
  return vals;
}

function parseQtiXml(xmlString) {
  const result = { type: null, answers: [], identifiers: [], dragPairs: [] };
  if (!xmlString || typeof xmlString !== 'string') return result;

  try {
    // 1. Gap Match (gapMatchInteraction)
    const gapMatches = findAllTags(xmlString, 'gapMatchInteraction');
    if (gapMatches.length > 0) {
      result.type = 'drag_drop';
      const gapTexts = {};
      for (const gt of findAllTags(gapMatches[0].inner, 'gapText')) {
        const id = getAttr(gt.attrs, 'identifier');
        if (id) gapTexts[id] = cleanHtml(gt.inner);
      }
      const pairs = getCorrectValues(xmlString);
      for (const pair of pairs) {
        const parts = pair.split(/\s+/).filter(Boolean);
        const gtId = parts.find(p => gapTexts[p]);
        const gapId = parts.find(p => p !== gtId) || '';
        if (gtId && gapTexts[gtId]) {
          result.answers.push(gapTexts[gtId]);
          result.identifiers.push(gtId);
          if (gapId) result.identifiers.push(gapId);
          result.dragPairs.push({ gtId, gapId, text: gapTexts[gtId] });
        }
      }
      if (result.answers.length > 0) return result;
    }

    // 2. Match Interaction (Category / Classification: T0 C0, T0 C1...)
    const matchInters = findAllTags(xmlString, 'matchInteraction');
    if (matchInters.length > 0) {
      result.type = 'match';
      const choiceMap = {};
      const set0Ids = new Set();
      const set1Ids = new Set();
      const sets = findAllTags(matchInters[0].inner, 'simpleMatchSet');

      sets.forEach((s, idx) => {
        for (const ch of findAllTags(s.inner, 'simpleAssociableChoice')) {
          const id = getAttr(ch.attrs, 'identifier');
          if (!id) continue;
          choiceMap[id] = cleanHtml(ch.inner);
          if (idx === 0) set0Ids.add(id);
          else set1Ids.add(id);
        }
      });

      if (Object.keys(choiceMap).length === 0) {
        for (const ch of findAllTags(matchInters[0].inner, 'simpleAssociableChoice')) {
          const id = getAttr(ch.attrs, 'identifier');
          if (id) choiceMap[id] = cleanHtml(ch.inner);
        }
      }

      const pairs = getCorrectValues(xmlString);
      for (const pair of pairs) {
        const parts = pair.split(/\s+/).filter(Boolean);
        if (parts.length < 2) continue;
        let termId = parts[0];
        let catId = parts[1];
        // Cambridge QTI: T* = Target (Category), C* = Choice (Word card)
        if (/^T\d/i.test(termId) && /^C\d/i.test(catId)) {
          [termId, catId] = [catId, termId];
        } else if (set0Ids.has(termId) && set1Ids.has(catId) && set0Ids.size < set1Ids.size) {
          [termId, catId] = [catId, termId];
        }
        const termText = choiceMap[termId] || '';
        const catText = choiceMap[catId] || '';
        if (termText) {
          result.answers.push(termText);
          result.identifiers.push(termId, catId);
          result.dragPairs.push({ gtId: termId, gapId: catId, text: termText, category: catText });
        }
      }
      if (result.answers.length > 0) return result;
    }

    // Build responseDeclaration map for textEntry / inlineChoice
    const respDecls = {};
    for (const rd of findAllTags(xmlString, 'responseDeclaration')) {
      const id = getAttr(rd.attrs, 'identifier');
      if (id) respDecls[id] = getCorrectValues(rd.inner);
    }

    // 3. Text Entry (textEntryInteraction)
    const textInters = findAllSelfOrOpenTags(xmlString, 'textEntryInteraction');
    if (textInters.length > 0) {
      result.type = 'fill';
      for (const ti of textInters) {
        const respId = getAttr(ti.attrs, 'responseIdentifier');
        if (respId) {
          result.identifiers.push(respId);
          const vals = respDecls[respId] || [];
          if (vals[0]) result.answers.push(cleanBracketedWord(vals[0]));
        }
      }
      if (result.answers.length > 0) return result;
    }

    // 4. Dropdown (inlineChoiceInteraction)
    const inlineChoices = findAllTags(xmlString, 'inlineChoiceInteraction');
    if (inlineChoices.length > 0) {
      result.type = 'dropdown';
      for (const ic of inlineChoices) {
        const respId = getAttr(ic.attrs, 'responseIdentifier');
        result.identifiers.push(respId);
        const correctVal = (respDecls[respId] || [])[0];
        const choices = findAllTags(ic.inner, 'inlineChoice');
        const matched = choices.find(c => getAttr(c.attrs, 'identifier') === correctVal);
        if (matched) result.answers.push(cleanHtml(matched.inner));
      }
      if (result.answers.length > 0) return result;
    }

    // 5. Choice Interaction (Radio / Checkbox)
    const choiceInters = findAllTags(xmlString, 'choiceInteraction');
    if (choiceInters.length > 0) {
      const ci = choiceInters[0];
      result.type = getAttr(ci.attrs, 'maxChoices') === '1' ? 'radio' : 'checkbox';
      const respId = getAttr(ci.attrs, 'responseIdentifier');
      if (respId) result.identifiers.push(respId);
      const correctIds = respId && respDecls[respId] ? respDecls[respId] : getCorrectValues(xmlString);
      const simpleChoices = findAllTags(ci.inner, 'simpleChoice');
      for (const id of correctIds) {
        result.identifiers.push(id);
        const sc = simpleChoices.find(c => getAttr(c.attrs, 'identifier') === id);
        if (sc) result.answers.push(cleanHtml(sc.inner));
      }
      if (result.answers.length > 0) return result;
    }

    // 6. Option 354 Metadata Feedback
    const opt354 = findAllTags(xmlString, 'option').find(o => getAttr(o.attrs, 'id') === '354');
    if (opt354 && /Correct answer:/i.test(opt354.inner)) {
      const stripped = cleanHtml(opt354.inner).replace(/Correct answer:/i, '').trim();
      if (stripped) {
        result.type = 'metadata_answer';
        result.answers = [stripped];
        return result;
      }
    }

    // 7. Fallback responseDeclaration
    const fills = [];
    for (const [rId, vals] of Object.entries(respDecls)) {
      result.identifiers.push(rId);
      const firstVal = vals[0];
      if (firstVal && !firstVal.startsWith('GTID') && !firstVal.startsWith('choice_') && !firstVal.startsWith('c_') && !/^[TC]\d+\s+[TC]\d+$/i.test(firstVal)) {
        fills.push(cleanBracketedWord(firstVal));
      }
    }
    if (fills.length > 0) {
      result.type = 'fill';
      result.answers = fills;
      return result;
    }

    return result;
  } catch (e) {
    return result;
  }
}

module.exports = { parseQtiXml };
