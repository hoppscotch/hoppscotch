import Papa from "papaparse";
import { IterationDataItem } from "../../types/collections";

export const parseIterationDataCsv = (
  csvData: string
): IterationDataItem[][] => {
  const parsedIterationData = Papa.parse(csvData, {
    header: true,
    skipEmptyLines: "greedy",
  }).data;

  return (
    parsedIterationData
      .map((item) => {
        const iterationDataItem = item as Record<string, unknown>;
        const keys = Object.keys(iterationDataItem);

        return (
          keys
            // Ignore keys with empty string values
            .filter((key) => iterationDataItem[key] !== "")
            .map(
              (key) =>
                <IterationDataItem>{
                  key: key,
                  initialValue: iterationDataItem[key],
                  currentValue: iterationDataItem[key],
                  secret: false,
                }
            )
        );
      })
      // Ignore items that result in an empty array
      .filter((item) => item.length > 0)
  );
};
