import { useLocation, useNavigate } from "react-router-dom";

export function useMovieActionLogin() {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();

  return (reason) => navigate("/login", { state: { returnTo: `${pathname}${search}${hash}`, reason } });
}
