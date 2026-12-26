import { Fragment } from "react";

/** Renders the small subset of markdown Genie emits: **bold** segments. */
export default function RichText({ text }: { text: string }) {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {segments.map((segment, index) =>
        segment.startsWith("**") && segment.endsWith("**") && segment.length > 4 ? (
          <strong key={index} className="font-semibold">
            {segment.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={index}>{segment}</Fragment>
        ),
      )}
    </>
  );
}
