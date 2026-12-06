import { act } from "react";
import { describe, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { ArrayParam, DateParam, useQueryParams } from "./useQueryParams";

describe("ArrayParam", () => {
  test("encode: 配列をそのまま返す", () => {
    expect(ArrayParam.encode(["a", "b"])).toEqual(["a", "b"]);
  });

  test("encode: undefinedの場合nullを返す", () => {
    expect(ArrayParam.encode(undefined as unknown as string[])).toBeNull();
  });

  test("decode: 配列をそのまま返す", () => {
    expect(ArrayParam.decode(["a", "b"])).toEqual(["a", "b"]);
  });

  test("decode: nullの場合nullを返す", () => {
    expect(ArrayParam.decode(null)).toBeNull();
  });
});

describe("DateParam", () => {
  test("encode: DateをISO日付文字列に変換する", () => {
    expect(DateParam.encode(new Date("2022-02-26"))).toBe("2022-02-26");
  });

  test("decode: 有効な日付文字列をDateに変換する", () => {
    const result = DateParam.decode(["2022-02-26"]);
    expect(result).toBeInstanceOf(Date);
    expect(result?.toISOString()).toBe(new Date("2022-02-26").toISOString());
  });

  test("decode: 無効な日付文字列の場合nullを返す", () => {
    expect(DateParam.decode(["invalid-date"])).toBeNull();
  });

  test("decode: 空文字列の場合nullを返す", () => {
    expect(DateParam.decode([""])).toBeNull();
  });

  test("decode: nullの場合nullを返す", () => {
    expect(DateParam.decode(null)).toBeNull();
  });
});

describe("useQueryParams", () => {
  test("all pattern", async () => {
    const setLocationMock = vi.fn();
    const { result, rerender } = await renderHook(
      (props?: { search: string }) =>
        useQueryParams(
          {
            c: ArrayParam,
            d: DateParam,
          },
          setLocationMock,
          props?.search ?? "",
          ""
        ),
      { initialProps: { search: "c=XXX&c=YYY&c=ZZZ&d=2022-02-26" } }
    );
    expect(result.current[0].c?.sort().toString()).toBe(["XXX", "YYY", "ZZZ"].sort().toString());
    expect(result.current[0].d?.toISOString()).toBe(new Date("2022-02-26").toISOString());

    await act(() => {
      result.current[1]({
        c: ["PPP", "QQQ", "RRR"],
        d: new Date("2022-02-27"),
      });
    });

    expect(setLocationMock).toHaveBeenCalledTimes(1);
    const [to, options] = setLocationMock.mock.calls[0] ?? [];
    expect(options).toEqual({ replace: true });

    await rerender({ search: (to as string).split("?")[1] ?? "" });
    expect(result.current[0].c?.sort().toString()).toBe(["PPP", "QQQ", "RRR"].sort().toString());
    expect(result.current[0].d?.toISOString()).toBe(new Date("2022-02-27").toISOString());
  });
  test("search prop の変更で復号値が再同期する", async () => {
    const { result, rerender } = await renderHook(
      (props?: { search: string }) =>
        useQueryParams({ a: ArrayParam, d: DateParam }, () => {}, props?.search ?? "", ""),
      { initialProps: { search: "a=first&d=2022-02-26" } }
    );
    expect(result.current[0].a).toEqual(["first"]);
    expect(result.current[0].d?.toISOString()).toBe(new Date("2022-02-26").toISOString());

    await rerender({ search: "a=second&d=2022-02-27" });

    expect(result.current[0].a).toEqual(["second"]);
    expect(result.current[0].d?.toISOString()).toBe(new Date("2022-02-27").toISOString());
  });
  test("empty parameters", async () => {
    const { result } = await renderHook(() =>
      useQueryParams(
        {
          c: ArrayParam,
          d: DateParam,
        },
        () => {},
        "",
        ""
      )
    );
    expect(result.current[0].c).toBeUndefined();
    expect(result.current[0].d).toBeUndefined();
  });
  test("other parameters", async () => {
    const { result } = await renderHook(() =>
      useQueryParams(
        {
          d: DateParam,
          e: DateParam,
          f: DateParam,
        },
        () => {},
        "d=YYYYY&e=&f=2022-13-29",
        ""
      )
    );
    expect(result.current[0].d).toBeNull();
    expect(result.current[0].e).toBeNull();
    expect(result.current[0].f).toBeNull();
  });

  test("setQueryParams with array values exercises toQueryParams array branch", async () => {
    const setLocationMock = vi.fn();
    const { result } = await renderHook(() =>
      useQueryParams(
        {
          tags: ArrayParam,
          date: DateParam,
        },
        setLocationMock,
        "",
        "/test"
      )
    );

    await act(() => {
      result.current[1]({
        tags: ["a", "b", "c"],
        date: new Date("2022-02-26"),
      });
    });

    expect(setLocationMock).toHaveBeenCalledTimes(1);
    const [to, options] = setLocationMock.mock.calls[0] ?? [];
    expect(options).toEqual({ replace: true });
    const params = new URLSearchParams((to as string).split("?")[1]);
    expect(params.getAll("tags")).toEqual(["a", "b", "c"]);
    expect(params.get("date")).toBe("2022-02-26");
  });

  test("setQueryParams with null encode result deletes parameter from URL", async () => {
    const setLocationMock = vi.fn();
    const { result } = await renderHook(() =>
      useQueryParams(
        {
          name: ArrayParam,
          value: ArrayParam,
        },
        setLocationMock,
        "name=hello&value=world",
        "/test"
      )
    );

    expect(result.current[0].name).toEqual(["hello"]);
    expect(result.current[0].value).toEqual(["world"]);

    await act(() => {
      result.current[1]({
        name: null,
      });
    });

    expect(setLocationMock).toHaveBeenCalledWith("/test?value=world", { replace: true });
  });

  test("toDecodedValues with existing query params maps all keys", async () => {
    const { result } = await renderHook(() =>
      useQueryParams(
        {
          date: DateParam,
          ids: ArrayParam,
        },
        () => {},
        "date=2022-02-26&ids=1&ids=2",
        ""
      )
    );

    expect(result.current[0].date?.toISOString()).toBe(new Date("2022-02-26").toISOString());
    expect(result.current[0].ids).toEqual(["1", "2"]);
  });
});
