import { describe, expect, test } from "vitest";
import { parseIterationDataCsv } from "../../options/test/iterationData";

describe("parseIterationDataCsv", () => {
  const expected = [
    [
      { key: "user", initialValue: "ann", currentValue: "ann", secret: false },
      { key: "id", initialValue: "1", currentValue: "1", secret: false },
    ],
    [
      { key: "user", initialValue: "bob", currentValue: "bob", secret: false },
      { key: "id", initialValue: "2", currentValue: "2", secret: false },
    ],
  ];

  test("parses short semicolon-separated CSV ending with a trailing newline", () => {
    const csv = "user;id\nann;1\nbob;2\n";
    expect(parseIterationDataCsv(csv)).toEqual(expected);
  });

  test("parses short tab-separated CSV ending with a trailing newline", () => {
    const csv = "user\tid\nann\t1\nbob\t2\n";
    expect(parseIterationDataCsv(csv)).toEqual(expected);
  });

  test("parses short semicolon-separated CSV with blank lines between and after rows", () => {
    const csv = "user;id\n\nann;1\n\nbob;2\n\n";
    expect(parseIterationDataCsv(csv)).toEqual(expected);
  });

  test("preserves rows with explicitly quoted whitespace-only values", () => {
    const csv = 'payload,id\nnormal,1\n" ",""\nlast,2\n';
    expect(parseIterationDataCsv(csv)).toEqual([
      [
        { key: "payload", initialValue: "normal", currentValue: "normal", secret: false },
        { key: "id", initialValue: "1", currentValue: "1", secret: false },
      ],
      [
        { key: "payload", initialValue: " ", currentValue: " ", secret: false },
      ],
      [
        { key: "payload", initialValue: "last", currentValue: "last", secret: false },
        { key: "id", initialValue: "2", currentValue: "2", secret: false },
      ],
    ]);
  });

  test("parses comma-separated CSV and ignores keys with empty values", () => {
    const csv = "user,id\nann,1\nbob,\n";
    expect(parseIterationDataCsv(csv)).toEqual([
      expected[0],
      [
        {
          key: "user",
          initialValue: "bob",
          currentValue: "bob",
          secret: false,
        },
      ],
    ]);
  });
});
