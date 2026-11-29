/* Format only whitespace between XML elements; preserve embedded source verbatim. */
(function (global) {
  'use strict';
  function format(source, doc, locations) {
    const root = doc.documentElement;
    const protectedTags = new Set(['datamodel', 'onentry', 'onexit', 'go', 'spawn']);
    const trivia = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g;
    function gapItems(gap) {
      if (gap.replace(trivia, '').trim()) return null;
      return gap.match(trivia) || [];
    }
    function emit(node, depth) {
      const range = locations.map.get(node);
      if (!range) throw new Error('Could not locate every XML element.');
      const raw = source.slice(range.start, range.end);
      if (protectedTags.has(node.localName) || node.getAttribute('xml:space') === 'preserve') return raw;
      if ([...node.childNodes].some(child => child.nodeType === 4 || (child.nodeType === 3 && child.data.trim()))) return raw;
      if (!node.children.length && ![...node.childNodes].some(child => child.nodeType === 8 || child.nodeType === 7)) return raw;
      const closeStart = source.lastIndexOf('</', range.end - 1);
      if (closeStart < range.openEnd) return raw;
      const items = [];
      let cursor = range.openEnd;
      for (const child of node.children) {
        const childRange = locations.map.get(child);
        if (!childRange) throw new Error('Could not locate every XML element.');
        const before = gapItems(source.slice(cursor, childRange.start));
        if (!before) return raw;
        items.push(...before, emit(child, depth + 1));
        cursor = childRange.end;
      }
      const after = gapItems(source.slice(cursor, closeStart));
      if (!after) return raw;
      items.push(...after);
      return source.slice(range.start, range.openEnd) + '\n' +
        items.map(item => '    '.repeat(depth + 1) + item).join('\n') + '\n' +
        '    '.repeat(depth) + source.slice(closeStart, range.end);
    }
    const range = locations.map.get(root);
    if (!range) throw new Error('Could not locate the XML structure.');
    const prefix = source.slice(0, range.start), suffix = source.slice(range.end);
    const before = gapItems(prefix), after = gapItems(suffix);
    const result = (before ? (before.length ? before.join('\n') + '\n' : '') : prefix) + emit(root, 0) +
      (after ? (after.length ? '\n\n' + after.join('\n\n') + '\n' : '\n') : suffix);
    return result.endsWith('\n') ? result : result + '\n';
  }
  global.SXMLFormat = {format};
})(window);
