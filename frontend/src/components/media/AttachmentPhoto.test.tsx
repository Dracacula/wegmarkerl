import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AttachmentPhoto } from './AttachmentPhoto';

const photo = () => screen.getByRole('img', { name: 'Hafen' });
function loads(width: number, height: number) {
  Object.defineProperties(photo(), { naturalWidth: { configurable: true, value: width }, naturalHeight: { configurable: true, value: height } });
  fireEvent.load(photo());
}

describe('AttachmentPhoto', () => {
  it('offers the small versions and never loads the original for a card', () => {
    render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="350px" />);
    expect(photo()).toHaveAttribute('srcset', '/api/attachments/a?size=thumb 640w, /api/attachments/a?size=page 1280w');
    expect(photo()).toHaveAttribute('sizes', '350px');
    expect(photo()).toHaveAttribute('src', '/api/attachments/a?size=thumb');
    expect(photo()).toHaveAttribute('loading', 'lazy');
  });

  it('offers the original too where the photo can be larger than the page size', () => {
    render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="100vw" offerOriginal />);
    expect(photo().getAttribute('srcset')).toMatch(/, \/api\/attachments\/a 2560w$/);
  });

  it('says how wide the versions of a portrait photo really are, because the server limits the longer edge', () => {
    render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="1056px" offerOriginal />);
    loads(360, 640);
    expect(photo()).toHaveAttribute('srcset', '/api/attachments/a?size=thumb 360w, /api/attachments/a?size=page 720w, /api/attachments/a 1440w');
    loads(1080, 1922);
    expect(photo().getAttribute('srcset')).toContain('thumb 360w');
  });

  it('keeps the widths of a landscape photo, and starts again with another photo', () => {
    const { rerender } = render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="350px" />);
    loads(640, 427);
    expect(photo().getAttribute('srcset')).toContain('thumb 640w');
    loads(360, 640);
    rerender(<AttachmentPhoto attachmentId="b" alt="Hafen" sizes="350px" />);
    expect(photo().getAttribute('srcset')).toContain('/api/attachments/b?size=thumb 640w');
  });

  it('stays within the share link', () => {
    render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="350px" shareToken="tok" />);
    expect(photo()).toHaveAttribute('src', '/api/shares/tok/attachments/a?size=thumb');
    expect(photo().getAttribute('srcset')).toContain('/api/shares/tok/attachments/a?size=page 1280w');
  });
});
