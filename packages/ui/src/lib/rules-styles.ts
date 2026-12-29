/** The same look for who reads and for who edits. The paragraphs inside a list exist only in some lists. */
export const rulesTextStyles =
  "min-w-0 text-base leading-relaxed text-foreground wrap-anywhere " +
  "[&>*+*]:mt-4 [&_blockquote>*+*]:mt-3 [&_li>*+*]:mt-1.5 [&_li+li]:mt-1.5 [&_li>:is(ul,ol)]:mt-1.5 " +
  "[&_:is(h2,h3,h4,h5,h6)]:font-display [&_:is(h2,h3,h4,h5,h6)]:font-semibold [&_:is(h2,h3,h4,h5,h6)]:text-ink " +
  "[&>*+:is(h2,h3,h4,h5,h6)]:mt-6 [&_h2]:text-lg [&_h3]:text-base [&_:is(h4,h5,h6)]:text-sm " +
  "[&_ul]:list-disc [&_:is(ul,ol)_ul]:list-[circle] [&_:is(ul,ol)_:is(ul,ol)_ul]:list-[square] [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-7 [&_li]:marker:text-muted-foreground [&_ol>li]:marker:font-num [&_ol>li]:marker:font-semibold " +
  "[&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 [&_blockquote]:text-fg-2 " +
  "[&_hr]:border-line [&>*+hr]:mt-6 [&>hr+*]:mt-6 " +
  "[&_a]:rounded-sm [&_a]:font-semibold [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4 [&_a]:outline-none [&_a]:focus-visible:ring-3 [&_a]:focus-visible:ring-ring"
