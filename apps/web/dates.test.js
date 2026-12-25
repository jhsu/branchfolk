import {test,expect} from "bun:test"
import {calendarDate,gedcomDate} from "./dates.js"

test("calendar and text entry round-trip exact dates without adding precision",()=>{
  expect(calendarDate("April 4, 1988")).toBe("1988-04-04")
  expect(calendarDate("1 JAN 987")).toBe("0987-01-01")
  expect(gedcomDate(calendarDate("29 FEB 2000")).value).toBe("29 FEB 2000")
  for(const text of ["","1900","APR 1988","about 14 Apr 1988","1900–1910","3/4/1950"])
    expect(calendarDate(text)).toBe("")
})

test("everyday dates become GEDCOM dates",()=>{
  for(const [input,value] of [
    ["1988","1988"],["april 14, 1988","14 APR 1988"],["14 Apr 1988","14 APR 1988"],["14th April 1988","14 APR 1988"],
    ["1988-04-14","14 APR 1988"],["1988-04","APR 1988"],["Sept 1920","SEP 1920"],["25/12/1950","25 DEC 1950"],["12/25/1950","25 DEC 1950"],
    ["about 1900","ABT 1900"],["c. 1900","ABT 1900"],["c1900","ABT 1900"],["~1900","ABT 1900"],["before March 1900","BEF MAR 1900"],["after 1900","AFT 1900"],
    ["1900-1910","BET 1900 AND 1910"],["between 1900 and 1910","BET 1900 AND 1910"],["from 1900 to May 1910","FROM 1900 TO MAY 1910"],
    ["BET 1 JAN 1900 AND 1910","BET 1 JAN 1900 AND 1910"],["  ",""]
  ]) expect(gedcomDate(input)).toEqual({value,known:true})
})

test("ambiguous, impossible and foreign dates stay as typed",()=>{
  for(const input of ["3/4/1950","31 FEB 1900","2020-13-01","JULIAN 3 MAR 1700","spring 1901","maybe","mayor 1900","44 BCE"])
    expect(gedcomDate(input)).toEqual({value:input,known:false})
})
