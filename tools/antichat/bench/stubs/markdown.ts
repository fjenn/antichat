/** The native markdown stream: keeps what it was given. */
export const shown = {text: ''};
export const createMarkdownStream = () => ({
  append(chunk: string) {
    shown.text += chunk;
  },
  reset(text: string) {
    shown.text = text;
  },
  end() {},
  dispose() {},
});
