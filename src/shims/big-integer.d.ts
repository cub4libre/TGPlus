declare module 'big-integer' {
  import type { BigInteger } from 'telegram/define';
  function bigInt(value?: number | string | bigint, base?: number): BigInteger;
  export = bigInt;
}
