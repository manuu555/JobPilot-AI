import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { MatchScorePill } from '@/components/JobCard';
import LandingPage from '@/pages/LandingPage';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';

describe('JobPilot AI Frontend Components', () => {
  it('renders eligible and ineligible match pills clearly', () => {
    const { rerender } = render(<MatchScorePill score={88} eligible={true} />);
    expect(screen.getByText('4.4/5')).toBeInTheDocument();
    expect(screen.getByText(/Apply/i)).toBeInTheDocument();

    rerender(<MatchScorePill score={82} eligible={false} />);
    expect(screen.getByText(/Ineligible/i)).toBeInTheDocument();
  });

  it('renders landing page hero headline and primary CTAs', () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <LandingPage />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(screen.getByRole('heading', { name: /Find work that fits your skills/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Search jobs/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create account/i })).toBeInTheDocument();
  });
});
