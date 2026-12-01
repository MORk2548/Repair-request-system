'use client';

import { ErrorPanel } from '../components/ErrorPanel';
import './globals.css';

// replaces the root layout when it fails, so it brings its own html and body
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="th">
      <body>
        <main>
          <ErrorPanel {...props} />
        </main>
      </body>
    </html>
  );
}
