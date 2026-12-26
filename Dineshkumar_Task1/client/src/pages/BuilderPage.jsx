import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useCart } from '../context/CartContext';

const STEPS = ['1. Base', '2. Sauce', '3. Cheese', '4. Vegetables'];

export default function BuilderPage() {
  const navigate = useNavigate();
  const { addItem, cartCount } = useCart();

  const [options, setOptions] = useState({
    bases: [],
    sauces: [],
    cheeses: [],
    vegetables: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [step, setStep] = useState(0);
  const [selectedBase, setSelectedBase] = useState(null);
  const [selectedSauce, setSelectedSauce] = useState(null);
  const [selectedCheese, setSelectedCheese] = useState(null);
  const [selectedVegetables, setSelectedVegetables] = useState([]);

  useEffect(() => {
    let active = true;
    api
      .get('/pizzas/options')
      .then((res) => {
        if (active) setOptions(res.data);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Could not load builder ingredients.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const toggleVegetable = (veg) => {
    setSelectedVegetables((prev) => {
      const exists = prev.some((item) => item._id === veg._id);
      if (exists) {
        return prev.filter((item) => item._id !== veg._id);
      }
      return [...prev, veg];
    });
  };

  const totalPrice =
    (selectedBase?.price || 0) +
    (selectedSauce?.price || 0) +
    (selectedCheese?.price || 0) +
    selectedVegetables.reduce((sum, veg) => sum + veg.price, 0);

  const canGoNext =
    (step === 0 && Boolean(selectedBase)) ||
    (step === 1 && Boolean(selectedSauce)) ||
    (step === 2 && Boolean(selectedCheese)) ||
    step === 3;

  const buildDraft = () => ({
    type: 'custom',
    pizzaName: 'Custom Pizza',
    unitPrice: totalPrice,
    quantity: 1,
    selections: {
      base: selectedBase,
      sauce: selectedSauce,
      cheese: selectedCheese,
      vegetables: selectedVegetables,
    },
  });

  const handleProceed = () => {
    if (!selectedBase || !selectedSauce || !selectedCheese) {
      setError('Please pick a base, sauce, and cheese before continuing.');
      return;
    }

    const draft = buildDraft();
    sessionStorage.setItem('pendingOrderDraft', JSON.stringify(draft));
    navigate('/summary', { state: draft });
  };

  const handleAddToCart = () => {
    if (!selectedBase || !selectedSauce || !selectedCheese) {
      setError('Please pick a base, sauce, and cheese before adding to cart.');
      return;
    }

    setError('');
    const result = addItem(buildDraft());
    if (result.ok) {
      setNotice('Custom pizza added to your cart! You can build another or go to checkout.');
      setStep(0);
      setSelectedBase(null);
      setSelectedSauce(null);
      setSelectedCheese(null);
      setSelectedVegetables([]);
    } else {
      setNotice('');
      setError(result.message || 'Could not add custom pizza to cart.');
    }
  };

  const renderSingleOptions = (items, selectedItem, onSelect) => (
    <div className="card-grid">
      {items.map((item) => {
        const isSelected = selectedItem?._id === item._id;
        const outOfStock = item.stock < 1;

        return (
          <button
            key={item._id}
            type="button"
            disabled={outOfStock}
            onClick={() => onSelect(item)}
            className={`option-card ${isSelected ? 'selected' : ''}`}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <strong>{item.name}</strong>
              <span className="price" style={{ fontSize: '1rem' }}>
                ₹{item.price}
              </span>
            </div>
            <span className="muted-text" style={{ fontSize: '0.84rem' }}>
              {outOfStock ? 'Out of stock' : `${item.stock} left in stock`}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Build Your Custom Pizza</h1>
          <p className="muted-text">
            Follow all 4 steps, then add to your cart or go straight to checkout.
          </p>
        </div>
        <div className="price" style={{ fontSize: '1.3rem' }}>
          Total: ₹{totalPrice}
        </div>
      </div>

      <div className="stepper">
        {STEPS.map((label, index) => (
          <div
            key={label}
            className={`step-pill ${index === step ? 'active' : index < step ? 'done' : ''}`}
          >
            {label}
          </div>
        ))}
      </div>

      {notice && (
        <div className="alert alert-success cart-alert">
          <span>{notice}</span>
          <Link to="/cart" className="btn btn-primary btn-sm">
            Go to Cart ({cartCount})
          </Link>
        </div>
      )}
      {error && <div className="alert alert-error">{error}</div>}
      {loading && <p className="muted-text">Loading ingredients...</p>}

      {!loading && (
        <>
          {step === 0 && (
            <>
              <h2 style={{ marginTop: 0 }}>Step 1: Choose a Pizza Base</h2>
              {renderSingleOptions(options.bases, selectedBase, setSelectedBase)}
            </>
          )}

          {step === 1 && (
            <>
              <h2 style={{ marginTop: 0 }}>Step 2: Choose a Sauce</h2>
              {renderSingleOptions(options.sauces, selectedSauce, setSelectedSauce)}
            </>
          )}

          {step === 2 && (
            <>
              <h2 style={{ marginTop: 0 }}>Step 3: Choose a Cheese Type</h2>
              {renderSingleOptions(options.cheeses, selectedCheese, setSelectedCheese)}
            </>
          )}

          {step === 3 && (
            <>
              <h2 style={{ marginTop: 0 }}>Step 4: Choose Vegetables (Multi-select)</h2>
              <p className="muted-text" style={{ marginBottom: '1rem' }}>
                Select as many vegetables as you like, or continue with none.
              </p>
              <div className="card-grid">
                {options.vegetables.map((veg) => {
                  const isSelected = selectedVegetables.some((item) => item._id === veg._id);
                  const outOfStock = veg.stock < 1;

                  return (
                    <button
                      key={veg._id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => toggleVegetable(veg)}
                      className={`option-card ${isSelected ? 'selected' : ''}`}
                    >
                      <div
                        style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}
                      >
                        <strong>{veg.name}</strong>
                        <span className="price" style={{ fontSize: '1rem' }}>
                          ₹{veg.price}
                        </span>
                      </div>
                      <span className="muted-text" style={{ fontSize: '0.84rem' }}>
                        {outOfStock
                          ? 'Out of stock'
                          : isSelected
                            ? 'Selected'
                            : `${veg.stock} left in stock`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="builder-actions">
            <button
              type="button"
              className="btn btn-outline"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              Back
            </button>

            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canGoNext}
                onClick={() => setStep((s) => Math.min(3, s + 1))}
              >
                Next Step
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={handleAddToCart}>
                  Add to Cart
                </button>
                <button type="button" className="btn btn-primary" onClick={handleProceed}>
                  Review Order Summary
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}