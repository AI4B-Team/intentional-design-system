import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), signInWithGoogle: vi.fn() }));
// Mock the supabase client so importing anything that touches it doesn't try to
// open a real network/websocket connection during the test.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      getSession: () => Promise.resolve({ data: { session: null } }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
    },
  },
}));

// Mock the auth context so we don't need the real provider tree.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    session: null,
    loading: false,
    signIn: auth.signIn,
    signUp: vi.fn(),
    signInWithGoogle: auth.signInWithGoogle,
    signOut: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import Login from "@/pages/Login";

describe("Login page", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  const submit = () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "test@example.com" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/ }));
  };

  it("allows retry when password sign-in rejects", async () => {
    auth.signIn.mockRejectedValue(new Error("Network unavailable"));
    submit();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Sign In$/ })).toBeEnabled());
    expect(auth.signIn).toHaveBeenCalledWith("test@example.com", "password123");
  });

  it("releases a stalled password sign-in after 15 seconds", async () => {
    vi.useFakeTimers();
    auth.signIn.mockReturnValue(new Promise(() => {}));
    submit();
    expect(screen.getByRole("button", { name: /signing in/i })).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(screen.getByRole("button", { name: /^Sign In$/ })).toBeEnabled();
  });

  it("allows retry when Google sign-in rejects", async () => {
    auth.signInWithGoogle.mockRejectedValue(new Error("Network unavailable"));
    render(<MemoryRouter><Login /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign In With Google" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign In With Google" })).toBeEnabled());
    expect(auth.signInWithGoogle).toHaveBeenCalledOnce();
  });

  it("renders email and password inputs and a submit action", () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    // Email + password inputs are present.
    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    expect(emailInput).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("type", "email");
    expect(passwordInput).toBeInTheDocument();

    // At least one Sign In button is rendered.
    expect(screen.getAllByRole("button", { name: /sign in/i }).length).toBeGreaterThan(0);
  });
});
