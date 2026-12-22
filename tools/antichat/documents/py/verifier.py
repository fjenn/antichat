def _ac_col(c):
    return getattr(c, 'rgb', None) if getattr(c, 'type', None) == 'rgb' else (getattr(c, 'type', None), getattr(c, 'theme', None))
def _ac_style(c):
    f = c.font
    return ((f.name, float(f.sz or 0), bool(f.b), bool(f.i), _ac_col(f.color)), (c.fill.fill_type, _ac_col(c.fill.fgColor)),
            c.number_format, c.border.bottom.style if c.border and c.border.bottom else None,
            c.alignment.horizontal if c.alignment else None)
def _ac_verify(orig, edited):
    p = []
    ext = orig.rsplit('.', 1)[-1].lower()
    try:
        if ext == 'xlsx':
            import openpyxl
            a, b = openpyxl.load_workbook(orig), openpyxl.load_workbook(edited)
            for n in a.sheetnames:
                if n not in b.sheetnames:
                    p.append(f"sheet '{n}' is missing"); continue
                sa, sb = a[n], b[n]
                lost = 0; seen = 0
                for row in sa.iter_rows():
                    for c in row:
                        if c.value is None and not c.has_style: continue
                        d = sb[c.coordinate]
                        if d.value != c.value: continue
                        seen += 1
                        if _ac_style(c) != _ac_style(d):
                            lost += 1
                if lost: p.append(f"sheet '{n}': {lost} of {seen} unchanged cells lost their formatting (font, fill, number format, border or alignment)")
                wa = {k: v.width for k, v in sa.column_dimensions.items() if v.width}
                wb_ = {k: sb.column_dimensions[k].width for k in wa}
                if any(round(wa[k] or 0, 2) != round(wb_[k] or 0, 2) for k in wa): p.append(f"sheet '{n}': column widths changed")
                if sa.freeze_panes != sb.freeze_panes: p.append(f"sheet '{n}': frozen panes changed")
                if not set(map(str, sa.merged_cells.ranges)) <= set(map(str, sb.merged_cells.ranges)): p.append(f"sheet '{n}': merged cells were lost")
        elif ext == 'docx':
            import docx
            a, b = docx.Document(orig), docx.Document(edited)
            bs = {(q.text, q.style.name if q.style is not None else None) for q in b.paragraphs}
            bt = {q.text: (q.style.name if q.style is not None else None) for q in b.paragraphs}
            restyled = [q.text[:40] for q in a.paragraphs if q.text.strip() and q.text in bt and (q.text, q.style.name if q.style is not None else None) not in bs]
            if restyled: p.append(f"{len(restyled)} paragraphs changed style, e.g. {restyled[0]!r}")
            missing = [s.name for s in a.styles if s.name not in {t.name for t in b.styles}]
            if missing: p.append(f"styles removed: {missing[:5]}")
            sa, sb = a.sections[0], b.sections[0]
            if (sa.left_margin, sa.right_margin, sa.top_margin, sa.bottom_margin, sa.page_width) != (sb.left_margin, sb.right_margin, sb.top_margin, sb.bottom_margin, sb.page_width): p.append("page margins or size changed")
            if [x.text for x in sa.header.paragraphs] != [x.text for x in sb.header.paragraphs]: p.append("the page header changed")
            kept = sum(1 for q in a.paragraphs if q.text.strip() and q.text in bt)
            total = sum(1 for q in a.paragraphs if q.text.strip())
            if total and kept < total * 0.5: p.append(f"only {kept} of {total} original paragraphs are still there")
        elif ext == 'pptx':
            from pptx import Presentation
            a, b = Presentation(orig), Presentation(edited)
            if (a.slide_width, a.slide_height) != (b.slide_width, b.slide_height): p.append("slide size changed")
            if [l.name for l in a.slide_layouts] != [l.name for l in b.slide_layouts]: p.append("the slide layouts or theme changed")
            bl = [s.slide_layout.name for s in b.slides]
            al = [s.slide_layout.name for s in a.slides]
            if len(bl) < len(al): p.append(f"{len(al) - len(bl)} original slides are missing")
            elif bl[:len(al)] != al: p.append("original slides changed layout")
            for i, (sa_, sb_) in enumerate(zip(a.slides, b.slides), 1):
                tb = "\n".join(sh.text_frame.text for sh in sb_.shapes if sh.has_text_frame)
                bs_ = {sh.shape_id: sh for sh in sb_.shapes if sh.has_text_frame}
                for sh in sa_.shapes:
                    if not sh.has_text_frame or not sh.text_frame.text.strip(): continue
                    other = bs_.get(sh.shape_id)
                    if other is None or not other.text_frame.text.strip():
                        if not any(line in tb for line in sh.text_frame.text.split("\n") if line.strip()):
                            p.append(f"slide {i} lost its text {sh.text_frame.text[:40]!r}")
                        continue
                    pa_ = [q.text for q in sh.text_frame.paragraphs if q.text.strip()]
                    pb_ = [q.text for q in other.text_frame.paragraphs if q.text.strip()]
                    if len(pb_) < len(pa_):
                        if all(t in other.text_frame.text for t in pa_):
                            p.append(f"slide {i}: {len(pa_)} separate paragraphs (bullets) were merged into {len(pb_)}; keep one paragraph per line")
                        elif (i, sh.shape_id) in globals().get('_AC_SET_TEXT', set()):
                            pass  # set_text replaces the whole body by definition
                        else:
                            p.append(f"slide {i}: {len(pa_) - len(pb_)} of {len(pa_)} paragraphs were removed from a text box")
    except Exception as e:
        p.append(f"the saved file could not be opened: {type(e).__name__}: {e}")
    return p
