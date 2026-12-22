def _ac_v(v):
    s = v if isinstance(v, str) else (v.isoformat() if hasattr(v, 'isoformat') else repr(v))
    s = s.replace('\n', ' / ')
    return s if len(s) <= 40 else s[:37] + '...'
def _ac_changes(orig, edited):
    ch = []
    ext = orig.rsplit('.', 1)[-1].lower()
    try:
        if ext == 'xlsx':
            import openpyxl
            a, b = openpyxl.load_workbook(orig), openpyxl.load_workbook(edited)
            for n in b.sheetnames:
                if n not in a.sheetnames:
                    ch.append(f"new sheet '{n}'"); continue
                sa, sb = a[n], b[n]
                rows = max(sa.max_row, sb.max_row); cols = max(sa.max_column, sb.max_column)
                for r in range(1, rows + 1):
                    for c in range(1, cols + 1):
                        x, y = sa.cell(r, c).value, sb.cell(r, c).value
                        if x != y:
                            ref = sb.cell(r, c).coordinate
                            key = sb.cell(1, 1).value
                            if r > 1 and key is not None and sa.cell(r, 1).value is not None:
                                ref += f" (row of {key}={_ac_v(sa.cell(r, 1).value)})"
                            ch.append(f"{n}!{ref}: {_ac_v(x) if x is not None else '(empty)'} -> {_ac_v(y) if y is not None else '(empty)'}")
            for n in a.sheetnames:
                if n not in b.sheetnames: ch.append(f"sheet '{n}' removed")
            # Formatting-only edits (bold, fill, number format) of cells whose value stayed.
            def sig(c):
                f = c.font
                return (bool(f.b), bool(f.i), f.u, getattr(f.color, 'rgb', None), c.fill.fill_type,
                        getattr(c.fill.fgColor, 'rgb', None), c.number_format)
            for n in b.sheetnames:
                if n not in a.sheetnames: continue
                sa, sb = a[n], b[n]
                restyled = [sb.cell(r, c).coordinate for r in range(1, min(sa.max_row, sb.max_row) + 1)
                            for c in range(1, min(sa.max_column, sb.max_column) + 1)
                            if sa.cell(r, c).value == sb.cell(r, c).value and sig(sa.cell(r, c)) != sig(sb.cell(r, c))]
                if restyled: ch.append(f"{n}: formatting changed in {len(restyled)} cells ({', '.join(restyled[:5])}{'...' if len(restyled) > 5 else ''})")
        elif ext == 'docx':
            import docx, difflib
            pa = [(q.style.name if q.style is not None else '', q.text) for q in docx.Document(orig).paragraphs]
            pb = [(q.style.name if q.style is not None else '', q.text) for q in docx.Document(edited).paragraphs]
            for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=pa, b=pb, autojunk=False).get_opcodes():
                if op == 'equal': continue
                for s, t in pa[i1:i2]: ch.append(f"removed paragraph [{s}] {_ac_v(t)}")
                for s, t in pb[j1:j2]: ch.append(f"new paragraph [{s}] {_ac_v(t)}")
            da, db = docx.Document(orig), docx.Document(edited)
            # Table cells, headers/footers, and run formatting of unchanged paragraphs (bold, italic, highlight, colour).
            for ti, (ta, tb) in enumerate(zip(da.tables, db.tables), 1):
                for ri, (ra, rb) in enumerate(zip(ta.rows, tb.rows), 1):
                    for ci, (ca, cb) in enumerate(zip(ra.cells, rb.cells), 1):
                        if ca.text != cb.text: ch.append(f"table {ti} row {ri} cell {ci}: {_ac_v(ca.text)} -> {_ac_v(cb.text)}")
            if len(da.tables) != len(db.tables): ch.append(f"tables: {len(da.tables)} -> {len(db.tables)}")
            for part in ('header', 'footer'):
                xa = [q.text for sec in da.sections for q in getattr(sec, part).paragraphs]
                xb = [q.text for sec in db.sections for q in getattr(sec, part).paragraphs]
                if xa != xb: ch.append(f"{part} text changed: {_ac_v(' | '.join(xb))}")
            def runs(q):
                return [(r.text, bool(r.bold), bool(r.italic), bool(r.underline), r.font.highlight_color,
                         getattr(r.font.color, 'rgb', None)) for r in q.runs if r.text]
            for i, (qa, qb) in enumerate(zip(da.paragraphs, db.paragraphs)):
                if qa.text == qb.text and qa.text.strip() and runs(qa) != runs(qb):
                    ch.append(f"paragraph {i} formatting changed: {_ac_v(qa.text)}")
        elif ext == 'pptx':
            from pptx import Presentation
            def slides(p):
                out = []
                for s in Presentation(p).slides:
                    title = s.shapes.title.text if s.shapes.title is not None else ''
                    body = [q.text for sh in s.shapes if sh.has_text_frame and sh != s.shapes.title
                            for q in sh.text_frame.paragraphs if q.text.strip()]
                    out.append((title, body))
                return out
            sa, sb = slides(orig), slides(edited)
            for i in range(max(len(sa), len(sb))):
                if i >= len(sa): ch.append(f"new slide {i + 1}: title {_ac_v(sb[i][0])}, text {_ac_v(' | '.join(sb[i][1]))}"); continue
                if i >= len(sb): ch.append(f"slide {i + 1} removed"); continue
                if sa[i][0] != sb[i][0]: ch.append(f"slide {i + 1} title: {_ac_v(sa[i][0])} -> {_ac_v(sb[i][0])}")
                if sa[i][1] != sb[i][1]: ch.append(f"slide {i + 1} text: {_ac_v(' | '.join(sa[i][1]))} -> {_ac_v(' | '.join(sb[i][1]))}")
    except Exception as e:
        ch.append(f"(could not compare: {type(e).__name__})")
    return ch
def _ac_outline(path):
    out = []
    ext = path.rsplit('.', 1)[-1].lower()
    if ext == 'xlsx':
        import openpyxl
        wb = openpyxl.load_workbook(path)
        for ws in wb.worksheets:
            out.append(f"sheet '{ws.title}' (used range {ws.dimensions}, {ws.max_row} rows, {ws.max_column} columns; last filled row {ws.max_row})")
            for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 40)):
                cells = [f"{c.coordinate}={_ac_v(c.value)}" for c in row if c.value is not None]
                if cells: out.append("  " + "  ".join(cells))
            if ws.max_row > 40: out.append(f"  ... rows 41-{ws.max_row} not shown")
    elif ext == 'docx':
        import docx
        for i, q in enumerate(docx.Document(path).paragraphs):
            if q.text.strip(): out.append(f"paragraph {i} [{q.style.name if q.style is not None else ''}] {_ac_v(q.text)}")
    elif ext == 'pptx':
        from pptx import Presentation
        p = Presentation(path)
        for i, s in enumerate(p.slides, 1):
            title = s.shapes.title.text if s.shapes.title is not None else ''
            out.append(f"slide {i} (layout '{s.slide_layout.name}'): title {_ac_v(title)}")
            for j, sh in enumerate(s.placeholders):
                if sh.has_text_frame and sh != s.shapes.title:
                    paras = [q.text for q in sh.text_frame.paragraphs if q.text.strip()]
                    if len(paras) <= 1:
                        out.append(f"  placeholder idx {sh.placeholder_format.idx}: {_ac_v(sh.text_frame.text)}")
                    else:
                        out.append(f"  placeholder idx {sh.placeholder_format.idx} ({len(paras)} paragraphs):")
                        out.extend(f"    - {_ac_v(q)}" for q in paras)
        out.append("layouts: " + ", ".join(f"{k}={l.name}" for k, l in enumerate(p.slide_layouts)))
    return out
