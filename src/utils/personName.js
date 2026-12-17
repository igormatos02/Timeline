/** Name of a person as the API returns it ('' without one). */
export const getPersonName = (person) => person?.personName || person?.person_name || person?.name || '';
