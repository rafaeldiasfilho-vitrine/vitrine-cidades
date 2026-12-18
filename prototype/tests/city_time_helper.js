"use strict";
/* A test date written the way a resident reads the clock in Ibirá (America/Sao_Paulo, UTC-3): the same instant
   whatever time zone the machine running the tests uses. monthIndex is 0-based, like new Date(). */
function cityDate(year, monthIndex, day, hours, minutes) {
  return new Date(Date.UTC(year, monthIndex, day, (hours || 0) + 3, minutes || 0));
}
module.exports = { cityDate };
