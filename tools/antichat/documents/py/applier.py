import copy as _ac_copy
class EditError(ValueError):
    pass
def _ac_norm(v):
    s = str(v).strip().lower() if v is not None else ''
    try:
        f = float(s)
        return ('n', f)
    except ValueError:
        return ('s', s)
def _ac_sheet(wb, name):
    if not name:
        return wb.active
    for ws in wb.worksheets:
        if ws.title.lower() == str(name).lower():
            return ws
    raise EditError(f"no sheet {name!r}; sheets: {wb.sheetnames}")
def _ac_headers(ws):
    return {str(c.value).strip().lower(): c.column for c in ws[1] if c.value is not None}
def _ac_col(ws, header):
    from openpyxl.utils import column_index_from_string
    if isinstance(header, int):
        return header
    h = _ac_headers(ws)
    key = str(header).strip().lower()
    if key in h:
        return h[key]
    if key.isalpha() and len(key) <= 3:
        return column_index_from_string(key.upper())
    raise EditError(f"no column {header!r}; headers: {[c.value for c in ws[1]]}")
def _ac_last_row(ws):
    r = ws.max_row
    while r > 1 and all(c.value is None for c in ws[r]):
        r -= 1
    return r
def _ac_value(v):
    # Only plain decimals become numbers: '00501' (a code), 'inf', 'nan', '1e5' stay text.
    import re as _re
    if isinstance(v, str):
        t = v.strip()
        if t.startswith('='):
            return t
        if _re.fullmatch(r'-?(0|[1-9][0-9]*)', t):
            return int(t)
        if _re.fullmatch(r'-?(0|[1-9][0-9]*)\.[0-9]+', t):
            return float(t)
    return v
def _ac_copy_style(src, dst):
    if src.has_style:
        dst._style = _ac_copy.copy(src._style)
def _ac_find_row(ws, match):
    if not isinstance(match, dict):
        match = {'equals': match}
    want = _ac_norm(match.get('equals', match.get('value')))
    if match.get('column') in (None, ''):
        # no column named: the first row (below the header) holding the value in any column
        for r in range(2, _ac_last_row(ws) + 1):
            if any(_ac_norm(ws.cell(r, c).value) == want for c in range(1, ws.max_column + 1)):
                return r
        raise EditError(f"no row contains {match.get('equals')!r}")
    col = _ac_col(ws, match['column'])
    rows = [r for r in range(2, _ac_last_row(ws) + 1) if _ac_norm(ws.cell(r, col).value) == want]
    if not rows:
        seen = [ws.cell(r, col).value for r in range(2, min(_ac_last_row(ws), 30) + 1)]
        raise EditError(f"no row where {match['column']!r} equals {match['equals']!r}; values: {seen}")
    return rows[0]
def _ac_xlsx(ops, src, dst):
    import openpyxl
    from openpyxl.utils import get_column_letter
    wb = openpyxl.load_workbook(src)
    for o in ops:
        kind = o.get('op')
        ws = _ac_sheet(wb, o.get('sheet'))
        if kind == 'set_cell':
            if o.get('cell'):
                cell = ws[o['cell']]
            elif o.get('row') is not None and o.get('column') is not None and not o.get('match'):
                cell = ws.cell(int(o['row']), _ac_col(ws, o['column']))
            else:
                if not o.get('match'):
                    raise EditError("set_cell needs cell ('C6'), or row + column, or match:{column, equals} + column")
                cell = ws.cell(_ac_find_row(ws, o['match']), _ac_col(ws, o['column']))
            cell.value = _ac_value(o['value'])
        elif kind == 'append_row':
            last = _ac_last_row(ws)
            r = last + 1
            vals = o['values']
            if isinstance(vals, dict):
                vals = {_ac_col(ws, k): v for k, v in vals.items()}
            else:
                vals = {i + 1: v for i, v in enumerate(vals)}
            for c in range(1, ws.max_column + 1):
                _ac_copy_style(ws.cell(last, c), ws.cell(r, c))
            for c, v in vals.items():
                ws.cell(r, c).value = _ac_value(v)
        elif kind == 'add_total_row':
            last = _ac_last_row(ws)
            r = last + 1
            for c in range(1, ws.max_column + 1):
                _ac_copy_style(ws.cell(last, c), ws.cell(r, c))
            ws.cell(r, _ac_col(ws, o.get('label_column') or 1)).value = o.get('label', 'Total')
            for h in o['sum_columns']:
                c = _ac_col(ws, h)
                L = get_column_letter(c)
                ws.cell(r, c).value = f"=SUM({L}2:{L}{last})"
        elif kind == 'add_column':
            c = ws.max_column + 1
            last = _ac_last_row(ws)
            _ac_copy_style(ws.cell(1, c - 1), ws.cell(1, c))
            ws.cell(1, c).value = o['header']
            ws.column_dimensions[get_column_letter(c)].width = ws.column_dimensions[get_column_letter(c - 1)].width
            formula = o.get('formula')
            values = o.get('values')
            for r in range(2, last + 1):
                _ac_copy_style(ws.cell(r, c - 1), ws.cell(r, c))
                if formula:
                    import re as _re
                    f = formula
                    for h, ci in sorted(_ac_headers(ws).items(), key=lambda kv: -len(kv[0])):
                        f = _re.sub(r'\{' + _re.escape(h) + r'\}', f"{get_column_letter(ci)}{r}", f, flags=_re.I)
                    f = _re.sub(r'\{row\}', str(r), f, flags=_re.I)
                    ws.cell(r, c).value = f if f.startswith('=') else '=' + f
                elif values is not None and r - 2 < len(values):
                    ws.cell(r, c).value = _ac_value(values[r - 2])
        elif kind == 'replace_text':
            n = 0
            for row in ws.iter_rows():
                for cell in row:
                    if isinstance(cell.value, str) and o['find'] in cell.value and (o.get('all') or not n):
                        cell.value = cell.value.replace(o['find'], o['replace'], -1 if o.get('all') else 1); n += 1
            if not n:
                raise EditError(f"text {o['find']!r} not found in sheet {ws.title!r}")
        else:
            raise EditError(f"unknown spreadsheet op {kind!r}")
    wb.save(dst)
def _ac_replace_in_runs(par, find, rep, every=False):
    # The first occurrence only, unless every (all:true). M9 review F4: the matches are found once in the runs' text,
    # so a replacement that contains `find` is never replaced again; each match is written into the run it starts in,
    # and only the matched characters leave the runs it spans, so every other run keeps its text and formatting.
    runs = list(par.runs)
    texts = [r.text for r in runs]
    full = ''.join(texts)
    if not find or find not in full:
        return False
    starts = []
    i = full.find(find)
    while i != -1:
        starts.append(i)
        if not every:
            break
        i = full.find(find, i + len(find))
    bounds, pos = [], 0
    for t in texts:
        bounds.append(pos)
        pos += len(t)
    changed = set()
    for s in reversed(starts):
        e = s + len(find)
        placed = False
        for j, b in enumerate(bounds):
            n = len(texts[j])
            if n == 0 or b + n <= s or b >= e:
                continue
            lo, hi = max(s - b, 0), min(e - b, n)
            texts[j] = texts[j][:lo] + ('' if placed else rep) + texts[j][hi:]
            placed = True
            changed.add(j)
    for j in changed:
        runs[j].text = texts[j]
    return True
def _ac_docx(ops, src, dst):
    import docx
    d = docx.Document(src)
    for o in ops:
        kind = o.get('op')
        if kind == 'replace_text':
            pars = list(d.paragraphs)
            if o.get('paragraph') is not None:
                i = int(o['paragraph'])
                if not 0 <= i < len(pars): raise EditError(f"no paragraph {i}; the document has {len(pars)}")
                pars = [pars[i]]
            elif o.get('style'):
                want = str(o['style']).lower()
                pars = [q for q in pars if q.style is not None and q.style.name.lower() == want]
                if not pars: raise EditError(f"no paragraph with style {o['style']!r}")
            every = bool(o.get('all'))
            n = 0
            for p in pars:
                if _ac_replace_in_runs(p, o['find'], o['replace'], every):
                    n += 1
                    if not every:
                        break
            if o.get('paragraph') is not None or o.get('style') or (n and not every):
                if not n: raise EditError(f"text {o['find']!r} not found in the selected paragraph(s)")
                continue
            for t in d.tables:
                for row in t.rows:
                    for cell in row.cells:
                        for p in cell.paragraphs:
                            if (every or not n) and _ac_replace_in_runs(p, o['find'], o['replace'], every):
                                n += 1
            if not n:
                raise EditError(f"text {o['find']!r} not found in the document")
        elif kind == 'append_paragraph':
            d.add_paragraph(o['text'], style=o.get('style') or None)
        elif kind == 'append_heading':
            d.add_paragraph(o['text'], style=f"Heading {int(o.get('level', 1))}")
        elif kind == 'append_bullets':
            style = 'List Bullet' if 'List Bullet' in [s.name for s in d.styles] else None
            for item in o['items']:
                d.add_paragraph(item, style=style)
        else:
            raise EditError(f"unknown document op {kind!r}")
    d.save(dst)
def _ac_slide(p, n):
    slides = list(p.slides)
    n = int(n)
    if not 1 <= n <= len(slides):
        raise EditError(f"no slide {n}; the deck has {len(slides)} slides")
    return slides[n - 1]
def _ac_body(s):
    for sh in s.placeholders:
        if sh.has_text_frame and sh != s.shapes.title:
            return sh.text_frame
    return None
def _ac_pptx(ops, src, dst):
    from pptx import Presentation
    p = Presentation(src)
    orig_titles = {i: (s.shapes.title.text if s.shapes.title is not None else '') for i, s in enumerate(p.slides, 1)}
    for o in ops:
        kind = o.get('op')
        if kind == 'set_title':
            s = _ac_slide(p, o['slide'])
            if s.shapes.title is None:
                raise EditError(f"slide {o['slide']} has no title placeholder")
            tf = s.shapes.title.text_frame
            if tf.paragraphs and tf.paragraphs[0].runs:
                tf.paragraphs[0].runs[0].text = o['text']
                for r in tf.paragraphs[0].runs[1:]:
                    r.text = ''
            else:
                s.shapes.title.text = o['text']
        elif kind == 'add_slide':
            names = [l.name for l in p.slide_layouts]
            want = o.get('layout') or ('Title and Content' if o.get('bullets') else 'Title Only')
            layout = p.slide_layouts[names.index(want)] if want in names else p.slide_layouts[min(5, len(names) - 1)]
            s = p.slides.add_slide(layout)
            if s.shapes.title is not None:
                s.shapes.title.text = o.get('title', '')
            body = _ac_body(s)
            for i, b in enumerate(o.get('bullets') or []):
                if body is None:
                    break
                if i == 0:
                    body.text = b
                else:
                    body.add_paragraph().text = b
        elif kind == 'set_text':
            import copy
            s = _ac_slide(p, o['slide'])
            body = _ac_body(s)
            if body is None:
                raise EditError(f"slide {o['slide']} has no text placeholder besides its title")
            lines = [str(x) for x in o['text']] if isinstance(o['text'], list) else str(o['text']).split('\n')
            want = [x.strip() for x in lines if x.strip()]
            have = [q.text.strip() for q in body.paragraphs if q.text.strip()]
            titles = {orig_titles.get(int(o['slide']), ''), s.shapes.title.text if s.shapes.title is not None else ''} - {''}
            # The body restated as it is (the outline's ' / ' join, or with the slide's title in front): nothing to do.
            if want == have or ' / '.join(want) == ' / '.join(have) or [x for x in want if x not in titles] == have:
                continue
            lines = want or ['']
            globals().setdefault('_AC_SET_TEXT', set()).add((int(o['slide']), next(
                (sh.shape_id for sh in s.placeholders if sh.has_text_frame and sh != s.shapes.title), None)))
            first = body.paragraphs[0]
            template = copy.deepcopy(first._p)
            for extra in body.paragraphs[1:]:
                extra._p.getparent().remove(extra._p)
            for k, line in enumerate(lines):
                if k:
                    body._txBody.append(copy.deepcopy(template))
                par = body.paragraphs[-1]
                if par.runs:
                    par.runs[0].text = line
                    for r in par.runs[1:]: r.text = ''
                else:
                    par.text = line
        elif kind == 'add_bullet':
            s = _ac_slide(p, o['slide'])
            body = _ac_body(s)
            if body is None:
                raise EditError(f"slide {o['slide']} has no text placeholder for bullets")
            last = body.paragraphs[-1]
            para = body.add_paragraph()
            para.level = last.level
            para.text = o['text']
        elif kind == 'replace_text':
            n = 0
            for i, s in enumerate(p.slides, 1):
                if o.get('slide') and int(o['slide']) != i:
                    continue
                for sh in s.shapes:
                    if sh.has_text_frame:
                        for par in sh.text_frame.paragraphs:
                            if (o.get('all') or not n) and _ac_replace_in_runs(par, o['find'], o['replace'], bool(o.get('all'))):
                                n += 1
            if not n:
                raise EditError(f"text {o['find']!r} not found")
        else:
            raise EditError(f"unknown presentation op {kind!r}")
    p.save(dst)
_AC_OPS = {
    'xlsx': ['set_cell', 'append_row', 'add_total_row', 'add_column', 'replace_text'],
    'docx': ['replace_text', 'append_paragraph', 'append_heading', 'append_bullets'],
    'pptx': ['set_title', 'set_text', 'add_slide', 'add_bullet', 'replace_text'],
}
_AC_ALIASES = {
    'set': 'set_cell', 'set_value': 'set_cell', 'update_cell': 'set_cell', 'modify_cell': 'set_cell', 'edit_cell': 'set_cell',
    'write_cell': 'set_cell', 'change_cell': 'set_cell', 'add_row': 'append_row', 'insert_row': 'append_row',
    'new_row': 'append_row', 'total_row': 'add_total_row', 'add_total': 'add_total_row', 'insert_column': 'add_column',
    'new_column': 'add_column', 'replace': 'replace_text', 'rename': 'replace_text', 'find_replace': 'replace_text',
    'edit_text': 'replace_text', 'change_text': 'replace_text', 'add_paragraph': 'append_paragraph',
    'insert_paragraph': 'append_paragraph', 'add_text': 'append_paragraph', 'add_heading': 'append_heading',
    'insert_heading': 'append_heading', 'add_bullets': 'append_bullets', 'add_list': 'append_bullets',
    'set_slide_title': 'set_title', 'change_title': 'set_title', 'edit_title': 'set_title', 'rename_slide': 'set_title',
    'insert_slide': 'add_slide', 'new_slide': 'add_slide', 'append_slide': 'add_slide', 'add_bullet_point': 'add_bullet',
    'append_bullet': 'add_bullet', 'insert_bullet': 'add_bullet',
}
_AC_FIELDS = {'range': 'cell', 'target': 'cell', 'address': 'cell', 'ref': 'cell', 'cell_ref': 'cell',
              'new_value': 'value', 'old': 'find', 'old_text': 'find', 'search': 'find', 'new': 'replace',
              'new_text': 'replace', 'replacement': 'replace', 'slide_number': 'slide', 'slide_index': 'slide',
              'name': 'header', 'column_name': 'header', 'content': 'text', 'bullet': 'text',
              'points': 'items', 'list': 'items'}
def _ac_infer(o, ext):
    # An entry without an op name: infer it from its fields (models often split one edit across entries).
    if 'sum_columns' in o: return 'add_total_row'
    if 'header' in o and ext == 'xlsx': return 'add_column'
    if 'find' in o and 'replace' in o: return 'replace_text'
    if 'items' in o: return 'append_bullets'
    if ext == 'xlsx' and ('match' in o or 'cell' in o) and 'value' in o: return 'set_cell'
    if ext == 'xlsx' and 'values' in o: return 'append_row'
    if ext == 'pptx' and 'slide' in o and 'title' in o and 'text' not in o: return 'set_title'
    if ext == 'pptx' and 'slide' in o and 'text' in o: return 'add_bullet'
    if ext == 'pptx' and 'title' in o: return 'add_slide'
    if ext == 'docx' and 'text' in o: return 'append_paragraph'
    return ''
_AC_WRAPPERS = {'paragraph': 'append_paragraph', 'heading': 'append_heading', 'bullets': 'append_bullets',
                'slide': 'add_slide', 'row': 'append_row', 'column': 'add_column', 'cell': 'set_cell',
                'title': 'set_title', 'bullet': 'add_bullet', 'replace': 'replace_text', 'total': 'add_total_row'}
def _ac_flatten(o):
    # {"paragraph": {"text": ...}} / {"op": "add_slide", "slide": {"title": ..., "items": [...]}}: a field whose value
    # is an object holding the real fields is unwrapped (its key hints the op when none is given).
    for k in list(o.keys()):
        v = o[k]
        if isinstance(v, dict) and k not in ('match', 'values'):
            del o[k]
            for kk, vv in v.items():
                o.setdefault(kk, vv)
            if not o.get('op') and k in _AC_WRAPPERS:
                o['op'] = _AC_WRAPPERS[k]
    if o.get('op') == 'add_slide' and 'items' in o and 'bullets' not in o:
        o['bullets'] = o.pop('items')
    return o
def _ac_normalize(o, ext):
    o = _ac_flatten(dict(o))
    o = {(_AC_FIELDS.get(k, k)): v for k, v in o.items()}
    # 'paragraph' is the docx paragraph number (replace_text paragraph:N); only a string there is the text.
    if isinstance(o.get('paragraph'), str) and not o['paragraph'].strip().isdigit() and 'text' not in o:
        o['text'] = o.pop('paragraph')
    op = str(o.get('op') or o.get('action') or o.get('type') or '').strip().lower().replace('-', '_').replace(' ', '_')
    op = _AC_ALIASES.get(op, op) or _ac_infer(o, ext)
    if op == 'set_title' and 'text' not in o and 'title' in o: o['text'] = o.pop('title')
    if op == 'replace_text' and 'find' not in o and ext == 'pptx' and 'slide' in o and ('text' in o or 'replace' in o):
        op = 'set_text'; o['text'] = o.pop('replace', None) or o.get('text')
    if op in ('set_subtitle', 'set_body', 'set_slide_text', 'change_subtitle'): op = 'set_text'
    if op in ('edit_slide', 'update_slide', 'modify_slide'):
        op = 'set_title' if 'title' in o and 'text' not in o else ('add_bullet' if 'text' in o else op)
        if op == 'set_title': o['text'] = o.pop('title')
    if op == 'set_cell' and 'cell' in o and isinstance(o['cell'], str) and '!' in o['cell']:
        o['sheet'], o['cell'] = o['cell'].split('!', 1)
    if op == 'replace_text' and 'replace' not in o and 'text' in o: o['replace'] = o.pop('text')
    need = {'set_cell': ['value'], 'append_row': ['values'], 'add_total_row': ['sum_columns'], 'add_column': ['header'],
            'replace_text': ['find', 'replace'], 'append_paragraph': ['text'], 'append_heading': ['text'],
            'append_bullets': ['items'], 'set_title': ['slide', 'text'], 'set_text': ['slide', 'text'],
            'add_slide': ['title'], 'add_bullet': ['slide', 'text']}.get(op, [])
    missing = [k for k in need if o.get(k) in (None, '', [])]
    if missing:
        raise EditError(f"operation {op} needs {', '.join(missing)} (got {sorted(k for k in o if k != 'op')})")
    if op not in _AC_OPS[ext]:
        raise EditError(f"unknown operation {o.get('op')!r} for a .{ext} file. Use one of: {', '.join(_AC_OPS[ext])}. "
                        "Examples: " + {'xlsx': '{"op":"set_cell","match":{"column":"item","equals":"Lantern"},"column":"quantity","value":0} '
                                         '{"op":"append_row","values":{"item":"Compass","quantity":12}}',
                                         'docx': '{"op":"replace_text","find":"Draft","replace":"Final"} {"op":"append_paragraph","text":"..."}',
                                         'pptx': '{"op":"set_title","slide":2,"text":"..."} {"op":"add_bullet","slide":3,"text":"..."}'}[ext])
    o['op'] = op
    return o
def _ac_apply(ops, src, dst):
    ext = src.rsplit('.', 1)[-1].lower()
    if isinstance(ops, dict): ops = [ops]
    ops = [o for o in ops if isinstance(o, dict) and any(v not in (None, '', [], {}) for v in o.values())]
    if not ops:
        raise EditError("the call had no operations, so nothing was changed. Call again with the operations for the request")
    ops = [_ac_normalize(o, ext) for o in ops]
    {'xlsx': _ac_xlsx, 'docx': _ac_docx, 'pptx': _ac_pptx}[ext](ops, src, dst)
