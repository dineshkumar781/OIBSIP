import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { cartCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.body.classList.remove('theme-customer', 'theme-admin');
    if (user?.role === 'admin') {
      document.body.classList.add('theme-admin');
    } else if (user?.role === 'user') {
      document.body.classList.add('theme-customer');
    }

    return () => {
      document.body.classList.remove('theme-customer', 'theme-admin');
    };
  }, [user]);

  const handleLogout = () => {
    const wasAdmin = user?.role === 'admin';
    logout();
    navigate(wasAdmin ? '/admin/login' : '/login');
  };

  const isActive = (path) => (location.pathname === path ? 'nav-link active' : 'nav-link');

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to={user?.role === 'admin' ? '/admin' : '/'} className="brand">
          <span className="brand-dot" aria-hidden="true" />
          SliceCraft
          {user?.role === 'admin' && <span className="brand-role-chip">Admin</span>}
        </Link>

        <nav className="nav-links">
          {!user && (
            <>
              <Link to="/" className={isActive('/')}>
                Menu
              </Link>
              <Link to="/login" className={isActive('/login')}>
                Login
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Sign Up
              </Link>
              <Link to="/admin/login" className="nav-link nav-subtle">
                Admin
              </Link>
            </>
          )}

          {user && user.role === 'user' && (
            <>
              <Link to="/" className={isActive('/')}>
                Pizzas
              </Link>
              <Link to="/builder" className={isActive('/builder')}>
                Build Pizza
              </Link>
              <Link to="/cart" className={isActive('/cart')}>
                My Cart
                {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
              </Link>
              <Link to="/orders" className={isActive('/orders')}>
                My Orders
              </Link>
              <span className="nav-user">{user.name}</span>
              <button type="button" onClick={handleLogout} className="btn btn-outline btn-sm">
                Logout
              </button>
            </>
          )}

          {user && user.role === 'admin' && (
            <>
              <Link to="/admin" className={isActive('/admin')}>
                Admin Panel
              </Link>
              <span className="nav-user">Admin Console</span>
              <button type="button" onClick={handleLogout} className="btn btn-outline btn-sm">
                Logout
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}