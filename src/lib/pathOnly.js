/** The page counter gets the path alone: a query or hash can hold what somebody typed. */
export const pathOnly = (event) => ({ ...event, url: event.url.split(/[?#]/, 1)[0] });
