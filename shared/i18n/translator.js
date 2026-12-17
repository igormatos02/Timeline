/**
 * t(path, params) over one dictionary: a key missing there is taken from the fallback dictionary,
 * and a key missing in both returns the path itself. {name} and {{name}} are replaced by params.
 */
export function createTranslator(dictionary, fallbackDictionary = null) {
  const lookup = (dict, keys) => {
    let result = dict;
    for (const key of keys) {
      if (result && typeof result === 'object' && key in result) result = result[key];
      else return null;
    }
    return result;
  };

  return (path, params = {}) => {
    if (!path || typeof path !== 'string') return '';
    const keys = path.split('.');
    let result = lookup(dictionary, keys);
    if (result === null) result = lookup(fallbackDictionary, keys) || path;

    if (typeof result === 'string') {
      let interpolated = result;
      for (const [pKey, pVal] of Object.entries(params)) {
        interpolated = interpolated.replace(new RegExp(`\\{{1,2}${pKey}\\}{1,2}`, 'g'), pVal);
      }
      return interpolated;
    }

    return result || path;
  };
}
