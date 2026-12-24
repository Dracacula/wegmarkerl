import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AttachmentPhoto } from './AttachmentPhoto';

const photo = () => screen.getByRole('img', { name: 'Hafen' });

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

  it('stays within the share link', () => {
    render(<AttachmentPhoto attachmentId="a" alt="Hafen" sizes="350px" shareToken="tok" />);
    expect(photo()).toHaveAttribute('src', '/api/shares/tok/attachments/a?size=thumb');
    expect(photo().getAttribute('srcset')).toContain('/api/shares/tok/attachments/a?size=page 1280w');
  });
});
