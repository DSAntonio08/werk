import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock, languageFor } from "./code-block";

const components: Components = {
  // Opening in a new window routes the link through the main process, which hands it to the system browser.
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  // Fenced blocks render their own <pre> in CodeBlock.
  pre: ({ children }) => <>{children}</>,
  code: ({ node: _node, className, children, ...props }) => {
    const text = String(children ?? "");
    const tag = /language-([\w+-]+)/.exec(className ?? "")?.[1];
    // Fenced blocks always end in a newline; inline code never contains one.
    if (!tag && !text.includes("\n")) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return <CodeBlock code={text.replace(/\n$/, "")} language={languageFor(tag)} />;
  },
  table: ({ node: _node, ...props }) => (
    <div className="md-table">
      <table {...props} />
    </div>
  ),
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
