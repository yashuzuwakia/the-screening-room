import { useLocation, useNavigate } from "react-router-dom";

// Route signed-out viewers through login before a protected title action.
export function useMovieActionLogin() {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();

  return (reason) => navigate("/login", { state: { returnTo: `${pathname}${search}${hash}`, reason } });
}
