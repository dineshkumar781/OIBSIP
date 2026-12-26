import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useSocket } from '../context/SocketContext';

const isPizzaInStock = (pizza) => {
  const ing = pizza.ingredients || {};
  const list = [ing.base, ing.sauce, ing.cheese, ...(ing.vegetables || [])];
  return list.every((item) => item && item.stock > 0);
};

export default function HomePage() {
  const { user } = useAuth();
  const { addItem, cartCount } = useCart();
  const socket = useSocket();
  const navigate = useNavigate();

  const [pizzas, setPizzas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cartNotice, setCartNotice] = useState('');

  const fetchPizzas = useCallback(async () => {
    try {
      const res = await api.get('/pizzas');
      setPizzas(res.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load pizza menu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPizzas();
  }, [fetchPizzas]);

  // Live refresh menu when admin adds, edits, or deletes a pizza
  useEffect(() => {
    if (!socket) return;
    const handlePizzasUpdated = () => fetchPizzas();
    socket.on('pizzas:updated', handlePizzasUpdated);
    return () => {
      socket.off('pizzas:updated', handlePizzasUpdated);
    };
  }, [socket, fetchPizzas]);

  const toDraft = (pizza) => {
    const ing = pizza.ingredients || {};
    return {
      type: 'variety',
      pizzaId: pizza._id,
      pizzaName: pizza.name,
      image: pizza.image || '',
      unitPrice: pizza.price,
      quantity: 1,
      selections: {
        base: ing.base,
        sauce: ing.sauce,
        cheese: ing.cheese,
        vegetables: ing.vegetables || [],
      },
    };
  };

  const handleOrderVariety = (pizza) => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.role === 'admin') {
      navigate('/admin');
      return;
    }
    const draft = toDraft(pizza);
    sessionStorage.setItem('pendingOrderDraft', JSON.stringify(draft));
    navigate('/summary', { state: draft });
  };

  const handleAddToCart = (pizza) => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.role === 'admin') {
      navigate('/admin');
      return;
    }
    setError('');
    const result = addItem(toDraft(pizza));
    if (result.ok) {
      setCartNotice(`Added "${pizza.name}" to your cart!`);
    } else {
      setCartNotice('');
      setError(result.message || 'Could not add item to cart.');
    }
  };

  return (
    <div className="page-container">
      <section className="hero">
        <div>
          <h1>Freshly Baked, Your Way</h1>
          <p>
            Add multiple signature varieties or custom pizzas to your cart, or order any favorite
            immediately with live stock availability and tracking.
          </p>
        </div>
        <Link to="/builder" className="btn btn-primary">
          Build Your Own Pizza
        </Link>
      </section>

      <div className="page-header">
        <div>
          <h2 className="page-title">Pizza Varieties</h2>
          <p className="muted-text">Ready-made classics linked directly to live kitchen stock.</p>
        </div>
        {user?.role === 'user' && cartCount > 0 && (
          <Link to="/cart" className="btn btn-primary btn-sm">
            View My Cart ({cartCount})
          </Link>
        )}
      </div>

      {cartNotice && (
        <div className="alert alert-success cart-alert">
          <span>{cartNotice}</span>
          <Link to="/cart" className="btn btn-primary btn-sm">
            Go to Cart ({cartCount})
          </Link>
        </div>
      )}

      {loading && <p className="muted-text">Loading pizzas...</p>}
      {error && <div className="alert alert-error">{error}</div>}

      {!loading && !error && (
        <div className="card-grid">
          {pizzas.map((pizza) => {
            const inStock = isPizzaInStock(pizza);
            const ing = pizza.ingredients || {};
            const tags = [
              ing.base?.name,
              ing.sauce?.name,
              ing.cheese?.name,
              ...(ing.vegetables || []).map((v) => v.name),
            ].filter(Boolean);

            return (
              <article key={pizza._id} className="card">
                <div className="pizza-card-media">
                  {pizza.image ? (
                    <img src={pizza.image} alt={pizza.name} className="pizza-card-img" />
                  ) : (
                    <div className="pizza-card-placeholder" aria-hidden="true">
                      <svg
                        width="44"
                        height="44"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 2L3 20l9-3 9 3L12 2z" />
                        <circle cx="12" cy="11" r="1" fill="currentColor" />
                        <circle cx="9.5" cy="14.5" r="1" fill="currentColor" />
                        <circle cx="14.5" cy="14.5" r="1" fill="currentColor" />
                      </svg>
                    </div>
                  )}
                </div>

                <h3 className="card-title">{pizza.name}</h3>
                <p className="card-desc">{pizza.description}</p>

                <div className="ingredient-tags">
                  {tags.map((name, idx) => (
                    <span key={`${name}-${idx}`} className="tag">
                      {name}
                    </span>
                  ))}
                </div>

                <div className="card-footer">
                  <span className="price">₹{pizza.price}</span>
                  <div className="card-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={!inStock}
                      onClick={() => handleAddToCart(pizza)}
                    >
                      Add to Cart
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!inStock}
                      onClick={() => handleOrderVariety(pizza)}
                    >
                      {inStock ? 'Order Now' : 'Out of Stock'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}