import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../lib/api';
import { useSession } from '../store/SessionContext';

/** One tap into a private sample campus, for anyone who won't fill in a form. */
const DemoButton = ({ className = 'btn btn--sky' }) => {
  const navigate = useNavigate();
  const { startDemo } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      await startDemo();
      navigate('/discover', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not start the demo.'));
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={start} disabled={busy}>
        {busy ? 'Setting up your demo…' : 'Try the demo, no sign-up'}
      </button>
      {error && <div className="banner banner--error" role="alert">{error}</div>}
    </>
  );
};

export default DemoButton;
