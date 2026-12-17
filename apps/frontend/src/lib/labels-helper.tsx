import dayjs from "dayjs";

export interface LabelsHelperItem {
  dt?: number;
}

interface LabelsHelperProps {
  data?: LabelsHelperItem[];
}

export const LabelsHelper = ({ data }: LabelsHelperProps): (string | null)[] | undefined => {
  return data?.map((item) => {
    return item ? dayjs.unix(item?.dt ?? 0).locale("uk").format("dddd, HH:mm") : null;
  });
};
