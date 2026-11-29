const ARTICLES = new Set(["il", "lo", "la", "i", "gli", "le", "un", "uno", "una", "l"]);
const MIN_DISTINCTIVE_WORD_LENGTH = 9;
const PREFIX_LENGTH = 9;

function normalizeWord(word) {
  return word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function tokenize(text) {
  return Array.from(text.matchAll(/[\p{L}\p{N}]+/gu), match => ({
    value: match[0],
    normalized: normalizeWord(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function findPhrase(textWords, phraseWords) {
  for (let start = 0; start <= textWords.length - phraseWords.length; start++) {
    if (phraseWords.every((word, offset) => textWords[start + offset].normalized === word)) {
      return {
        start: textWords[start].start,
        end: textWords[start + phraseWords.length - 1].end,
      };
    }
  }
  return null;
}

function scanHtmlForLinks(html, allArgomenti, currentId) {
  if (!html || !Array.isArray(allArgomenti) || allArgomenti.length === 0) return [];

  const container = document.createElement("div");
  container.innerHTML = html;
  const plainText = container.innerText || container.textContent || "";
  const textWords = tokenize(plainText);
  const candidates = [];

  for (const argomento of allArgomenti) {
    if (
      argomento.id === Number(currentId) ||
      typeof argomento.titolo !== "string" ||
      argomento.titolo.trim().length < 3
    ) continue;

    const titleWords = tokenize(argomento.titolo.trim()).map(word => word.normalized);
    if (titleWords.length === 0) continue;

    const phraseCandidates = [titleWords];
    if (ARTICLES.has(titleWords[0]) && titleWords.length > 1) {
      phraseCandidates.push(titleWords.slice(1));
    }

    let match = null;
    let quality = 0;
    for (const candidate of phraseCandidates) {
      match = findPhrase(textWords, candidate);
      if (match) break;
    }

    if (!match) {
      const distinctiveWords = titleWords.filter(word => word.length >= MIN_DISTINCTIVE_WORD_LENGTH);
      let partialMatch = null;
      for (const candidate of distinctiveWords) {
        const prefix = candidate.slice(0, PREFIX_LENGTH);
        for (const word of textWords) {
          if (word.normalized === candidate) {
            partialMatch = { match: { start: word.start, end: word.end }, quality: 1 };
            break;
          }
          if (
            !partialMatch &&
            candidate.length > PREFIX_LENGTH &&
            word.normalized.startsWith(prefix)
          ) {
            partialMatch = { match: { start: word.start, end: word.end }, quality: 2 };
          }
        }
        if (partialMatch?.quality === 1) break;
      }
      if (partialMatch) {
        match = partialMatch.match;
        quality = partialMatch.quality;
      }
    }

    if (match) {
      candidates.push({
        term: plainText.slice(match.start, match.end),
        argomento,
        approved: true,
        start: match.start,
        end: match.end,
        quality,
      });
    }
  }

  const accepted = [];
  for (const candidate of candidates.sort((a, b) => a.quality - b.quality)) {
    const overlaps = accepted.some(item => candidate.start < item.end && candidate.end > item.start);
    if (!overlaps) accepted.push(candidate);
  }

  return accepted.map(({ start, end, quality, ...suggestion }) => suggestion);
}

module.exports = { scanHtmlForLinks };
