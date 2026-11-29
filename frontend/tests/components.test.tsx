// React Testing Library: quiz behaviour, validation and error states.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QuizRunner, type Attempt } from '@/components/QuizRunner';
import { CourseForm, emptyCourse } from '@/components/CourseForm';
import { ErrorNote, Progress } from '@/components/ui';
import { ApiError } from '@/lib/api';

afterEach(cleanup);

const attempt: Attempt = {
  id: 1, attempt_no: 1, expires_at: null, server_now: new Date().toISOString(),
  questions: [{ key: 'q1', prompt: 'Pick two', type: 'multiple', points: 1, options: [{ id: 'a', text: 'Alpha' }, { id: 'b', text: 'Beta' }] }],
};

describe('QuizRunner', () => {
  it('submits the selected options', () => {
    const onSubmit = vi.fn();
    render(<QuizRunner attempt={attempt} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByLabelText('Alpha'));
    fireEvent.click(screen.getByLabelText('Beta'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit attempt' }));
    expect(onSubmit).toHaveBeenCalledWith({ q1: ['a', 'b'] });
  });
  it('asks before submitting unanswered questions', () => {
    const onSubmit = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<QuizRunner attempt={attempt} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit attempt' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('forms and states', () => {
  it('shows visible validation and does not save invalid courses', () => {
    const onSave = vi.fn();
    render(<CourseForm initial={emptyCourse} label="Create draft" onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(screen.getByText('Title needs at least 3 characters')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
  it('renders a safe API error with retry', () => {
    const retry = vi.fn();
    render(<ErrorNote error={new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong')} retry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
  it('exposes progress accessibly and clamps it', () => {
    render(<Progress value={140} label="Course progress" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  });
});
