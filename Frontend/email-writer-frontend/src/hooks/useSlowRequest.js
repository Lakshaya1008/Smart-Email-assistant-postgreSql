import { useState } from 'react';

/** Loading state for one request, with `slow` set once it has taken long enough to explain. */
export const useSlowRequest = () => {
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);

  const run = async (request) => {
    setLoading(true);
    const timer = setTimeout(() => setSlow(true), 7000);
    try {
      return await request();
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setLoading(false);
    }
  };

  return { loading, slow, run };
};
