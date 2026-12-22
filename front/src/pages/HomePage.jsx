import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../service/authContext';

function HomePage() {
  const { user } = useAuth();
  if (user) return <Navigate to="/chat" replace />;

  return (
    <div className="d-flex flex-column justify-content-center align-items-center vh-100 bg-light">
      <h1 className="mb-4">Vocalink</h1>
      <div className="d-flex gap-2">
        <Link className="btn btn-success" to="/login">Log In</Link>
        <Link className="btn btn-primary" to="/register">Sign Up</Link>
      </div>
    </div>
  );
}
export default HomePage;
