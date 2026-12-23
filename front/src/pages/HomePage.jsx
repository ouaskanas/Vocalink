import { Navigate } from 'react-router-dom';
import { useAuth } from '../service/authContext';

function HomePage() {
  const { user } = useAuth();
  return <Navigate to={user ? '/chat' : '/login'} replace />;
}

export default HomePage;
